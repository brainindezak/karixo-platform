// ─── KARIXO DATABASE SEED — SECURE DEVELOPMENT TEST ACCOUNTS ─────────────
// Seeds canonical reference data and local development fixtures. Demo users,
// specialists and requests are never created in deployed environments.

import { db } from "./index";
import { eq, sql } from "drizzle-orm";
import {
  users,
  clientProfiles,
  specialistProfiles,
  provinces,
  cities,
  categories,
  services,
  specialistServices,
  specialistServiceQualifications,
  requests,
  roles,
  permissions,
  rolePermissions,
  userRoles,
} from "./schema";
import { RBAC_DEFAULT_PERMISSIONS, RBAC_DEFAULT_ROLES } from "./rbacSeed";
import { ensureQualificationRows, slugFromServiceId } from "@/core/trust/qualification-db";
import { isIdentityApproved } from "@/core/trust/qualification";
import { getServiceRiskProfile } from "./service-risk";

type NewUser = typeof users.$inferInsert;
type NewRequest = typeof requests.$inferInsert;
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { PROVINCES } from "./geography";
import { CATEGORIES, SPECIALTY_BY_SLUG, serviceIdFromSlug } from "./taxonomy";
import { isProductionRuntime } from "@/core/dev/devMode";
import { buildTaxonomySeedRows } from "./taxonomy-seed";
import { buildSpecialistSeedRows } from "./specialist-seed-data";

async function main() {
  const isProdRuntime = isProductionRuntime();
  const allowTestSeed = process.env.ALLOW_TEST_SEED === "true";
  const isDeployedRuntime = Boolean(
    process.env.NETLIFY || process.env.VERCEL || process.env.CONTEXT
  );

  // Refuse before any writes. Even an explicit test flag must never seed demo
  // identities into production, deploy previews or branch deployments.
  if ((isDeployedRuntime || isProdRuntime) && allowTestSeed) {
    throw new Error("Test/demo seed data is forbidden in production and deployed runtimes");
  }

  const seedDevelopmentFixtures = !isDeployedRuntime && !isProdRuntime;
  console.log(
    `Seeding in ${isProdRuntime ? "production" : isDeployedRuntime ? "deployed preview" : "local development"} mode`
  );

  // 1. Geography (Provinces & Cities) — FIRST so FKs succeed
  const provinceRows = PROVINCES.map((p) => ({ id: p.slug, name: p.name, slug: p.slug }));
  await db.insert(provinces).values(provinceRows).onConflictDoNothing();
  const cityRows = PROVINCES.flatMap((p) =>
    p.counties.flatMap((county) =>
      county.cities.map((city) => ({
        id: city.slug,
        provinceId: p.slug,
        name: city.name,
        slug: city.slug,
      }))
    )
  );
  await db.insert(cities).values(cityRows).onConflictDoNothing();
  console.log(`seeded ${provinceRows.length} provinces, ${cityRows.length} cities`);

  // 2. Categories & Services — full taxonomy mirror (single source of truth).
  // 25 top-level categories + 100 subcategory rows (parent_id = category) +
  // 901 service rows (category_id = subcategory slug, id = svc_<slug>).
  const { categoryRows, serviceRows } = buildTaxonomySeedRows();
  // Upsert (not do-nothing): the DB is a pure mirror of taxonomy.ts — any row
  // whose mapping changed (e.g. legacy services pointing at top-level
  // categories instead of their subcategory) must be corrected on re-seed.
  await db
    .insert(categories)
    .values(categoryRows)
    .onConflictDoUpdate({
      target: categories.id,
      set: {
        name: sql`excluded.name`,
        slug: sql`excluded.slug`,
        icon: sql`excluded.icon`,
        parentId: sql`excluded.parent_id`,
        sortOrder: sql`excluded.sort_order`,
      },
    });
  console.log(`seeded ${categoryRows.length} categories (${CATEGORIES.length} top + ${categoryRows.length - CATEGORIES.length} subcategory hierarchy)`);

  await db
    .insert(services)
    .values(serviceRows)
    .onConflictDoUpdate({
      target: services.id,
      set: {
        categoryId: sql`excluded.category_id`,
        name: sql`excluded.name`,
        slug: sql`excluded.slug`,
        sortOrder: sql`excluded.sort_order`,
      },
    });
  console.log(`seeded ${serviceRows.length} services`);

  // 3. Development fixtures — never seeded in a production runtime. The
  // client-visible NEXT_PUBLIC_USE_MOCK_API flag cannot create test accounts.
  if (seedDevelopmentFixtures) {
    const userRows: NewUser[] = TEST_ACCOUNTS.map((a) => ({
      id: a.id,
      phone: a.phone,
      firstName: a.firstName,
      lastName: a.lastName,
      role: a.role,
      isActive: true,
      isVerified: a.role !== "specialist" ? true : isIdentityApproved(a.verificationStatus),
    }));

    await db.insert(users).values(userRows).onConflictDoNothing();
    console.log(`seeded ${userRows.length} secure test users`);

    // Client profile
    const customerAccount = TEST_ACCOUNTS.find((a) => a.role === "client");
    if (customerAccount) {
      await db
        .insert(clientProfiles)
        .values({ id: `cli_${customerAccount.id}`, userId: customerAccount.id })
        .onConflictDoNothing();
      console.log(`seeded client profile for ${customerAccount.phone}`);
    }

    // Specialist profiles
    const verifiedSpec = TEST_ACCOUNTS.find((a) => a.phone === "09012346778");
    const unverifiedSpec = TEST_ACCOUNTS.find((a) => a.phone === "09137343504");

    const specRows = [];

    if (verifiedSpec) {
      specRows.push({
        id: "spc_verified_dev",
        userId: verifiedSpec.id,
        verificationStatus: "verified" as const,
        verificationLevel: "PROFESSIONALLY_VERIFIED" as const,
        isAvailable: true,
        bio: "متخصص ارشد تاسیسات، سیستم‌های برودتی و حرارتی با ۱۲ سال سابقه کاری رسمی و گواهینامه‌های معتبر.",
        experienceYears: 12,
        rating: "4.8",
        totalReviews: 156,
        completedJobs: 240,
        responseTimeMinutes: 15,
        provinceId: "tehran",
        cityId: "tehran-city-0",
        skills: ["تعمیرات تخصصی", "نصب حرفه‌ای", "مشاوره فنی", "سرمایش و گرمایش"],
        // profileCompletionScore is NOT seeded: step 7 below computes it with the
        // live formula. A constant here drifted (95 stored vs 38 real) because the
        // seed provides bio+skills+verification only — 3 of the 8 items.
        accountAgeDays: 400,
        trustScore: 92,
        trustLevel: "TRUSTED" as const,
      });
    }

    if (unverifiedSpec) {
      specRows.push({
        id: "spc_unverified_dev",
        userId: unverifiedSpec.id,
        verificationStatus: "pending" as const,
        verificationLevel: "BASIC" as const,
        isAvailable: true,
        bio: "متخصص خدمات فنی ساختمان در حال تکمیل احراز هویت.",
        experienceYears: 2,
        rating: "0",
        totalReviews: 0,
        completedJobs: 5,
        responseTimeMinutes: 60,
        provinceId: "tehran",
        cityId: "tehran-city-0",
        skills: ["خدمات عمومی", "تاسیسات"],
        // See above — computed in step 7, never hard-coded.
        accountAgeDays: 10,
        trustScore: 35,
        trustLevel: "NEW" as const,
      });
    }

    if (specRows.length > 0) {
      await db
        .insert(specialistProfiles)
        .values(specRows as any)
        .onConflictDoUpdate({
          target: specialistProfiles.id,
          set: {
            bio: sql`excluded.bio`,
            experienceYears: sql`excluded.experience_years`,
            rating: sql`excluded.rating`,
            totalReviews: sql`excluded.total_reviews`,
            completedJobs: sql`excluded.completed_jobs`,
            responseTimeMinutes: sql`excluded.response_time_minutes`,
            skills: sql`excluded.skills`,
            verificationStatus: sql`excluded.verification_status`,
            isAvailable: sql`excluded.is_available`,
            provinceId: sql`excluded.province_id`,
            cityId: sql`excluded.city_id`,
          },
        });
      console.log(`seeded ${specRows.length} specialist profiles`);
    }

    // 3b. Curated seed specialists (P3 seed parity)
    // The specialists that used to live in the in-memory registry are loaded
    // into PostgreSQL so search/sitemap keep showing them after the DB-first
    // cutover. Verified+active records map to `approved` (visible publicly);
    // the intentionally-unverified record maps to `pending` (hidden).
    const curated = buildSpecialistSeedRows();
    if (curated.profiles.length > 0) {
      await db.insert(users).values(curated.users).onConflictDoNothing();
      await db
        .insert(specialistProfiles)
        .values(curated.profiles as any)
        .onConflictDoUpdate({
          target: specialistProfiles.id,
          set: {
            bio: sql`excluded.bio`,
            experienceYears: sql`excluded.experience_years`,
            skills: sql`excluded.skills`,
            verificationStatus: sql`excluded.verification_status`,
            isAvailable: sql`excluded.is_available`,
            rating: sql`excluded.rating`,
            totalReviews: sql`excluded.total_reviews`,
            completedJobs: sql`excluded.completed_jobs`,
            responseTimeMinutes: sql`excluded.response_time_minutes`,
            provinceId: sql`excluded.province_id`,
            cityId: sql`excluded.city_id`,
            minProjectPrice: sql`excluded.min_project_price`,
          },
        });
      console.log(`seeded ${curated.profiles.length} curated specialist profiles (P3 parity)`);

      // Curated specialists' declared expertise → specialist_services rows so
      // the marketplace category/subcategory/specialty filters match them
      // (taxonomy slugs resolved to canonical svc_ ids — one source of truth).
      if (curated.specialistServices.length > 0) {
        await db.insert(specialistServices).values(curated.specialistServices).onConflictDoNothing();
        console.log(`seeded ${curated.specialistServices.length} specialist_services rows for curated specialists`);
      }
    }

    // Dev verified specialist → real taxonomy services so marketplace
    // filters (facilities cooling/heating) show the demo specialist.
    if (verifiedSpec) {
      const devServices = ["ac-repair", "ac-install", "ac-gas-charge", "evap-cooler", "package-repair", "water-heater"]
        .filter((slug) => SPECIALTY_BY_SLUG.has(slug))
        .map((slug) => ({ specialistId: "spc_verified_dev", serviceId: serviceIdFromSlug(slug) }));
      if (devServices.length > 0) {
        await db.insert(specialistServices).values(devServices).onConflictDoNothing();
        console.log(`seeded ${devServices.length} specialist_services rows for dev verified specialist`);
      }
    }

    // ── Service qualifications (deterministic refinement) ─────────────────
    // Migration 0031 backfills every pre-existing claim as
    // review_required/legacy — the honest "insufficient data" state. The seed
    // refines ONLY what the shared engine proves:
    //   legacy + identity-approved + LOW risk → approved (path auto)
    // MEDIUM/HIGH stay review_required until admin review; CRITICAL without an
    // approved license stays review_required («نیاز به مجوز»). There is NEVER
    // a random approve/reject.
    const profileRows = await db
      .select({ id: specialistProfiles.id, verificationStatus: specialistProfiles.verificationStatus })
      .from(specialistProfiles);
    const profileStatusById = new Map(profileRows.map((p) => [p.id, p.verificationStatus]));

    const claimRows = await db
      .select({ specialistId: specialistServices.specialistId, serviceId: specialistServices.serviceId })
      .from(specialistServices);

    for (const claim of claimRows) {
      await ensureQualificationRows(db, {
        specialistId: claim.specialistId,
        identityApproved: isIdentityApproved(profileStatusById.get(claim.specialistId)),
        serviceIds: [claim.serviceId],
      });
    }

    const qualificationRows = await db.select().from(specialistServiceQualifications);
    let autoApproved = 0;
    for (const q of qualificationRows) {
      const risk = getServiceRiskProfile(slugFromServiceId(q.serviceId));
      if (!risk || risk.risk !== "LOW") continue;
      if (!isIdentityApproved(profileStatusById.get(q.specialistId))) continue;
      if (q.status === "review_required" || q.status === "pending") {
        await db
          .update(specialistServiceQualifications)
          .set({ status: "approved", path: "auto", updatedAt: new Date() })
          .where(eq(specialistServiceQualifications.id, q.id));
        autoApproved++;
      }
    }
    console.log(`seeded service qualifications: ${autoApproved} LOW+identity auto-approved, rest review_required/pending`);

    // 4. Demo requests
    const customerUserId = customerAccount?.id || "usr_customer_dev";
    const customerClientId = `cli_${customerUserId}`;

    const requestRows: NewRequest[] = [
      {
        id: "req_001",
        clientId: customerClientId,
        userId: customerUserId,
        categoryId: "facilities",
        serviceId: "svc_ac_repair",
        provinceId: "tehran",
        cityId: "tehran-city-0",
        title: "تعمیر کولر گازی ۲۴۰۰۰ در تهران",
        description: "کولر گازی ال‌جی سرمایش ندارد. نیاز به شارژ گاز R410 و سرویس کامل دارد.",
        address: "تهران، خیابان ولیعصر، پلاک ۱۲۳",
        budgetMin: "400000",
        budgetMax: "1200000",
        status: "waiting_for_offers",
        isUrgent: true,
        preferredDate: new Date(Date.now() + 86400000),
        createdAt: new Date(Date.now() - 3600000),
      },
    ];
    await db.insert(requests).values(requestRows).onConflictDoNothing();
    console.log(`seeded ${requestRows.length} demo requests`);

    // 5. RBAC
    const permRows = await db
      .insert(permissions)
      .values(RBAC_DEFAULT_PERMISSIONS)
      .onConflictDoNothing()
      .returning({ id: permissions.id, key: permissions.key });

    const allPerms = permRows.length > 0 ? permRows : await db.select({ id: permissions.id, key: permissions.key }).from(permissions);
    const permMap = new Map(allPerms.map((p) => [p.key, p.id]));

    for (const seedRole of RBAC_DEFAULT_ROLES) {
      const [role] = await db
        .insert(roles)
        .values({
          key: seedRole.key,
          name: seedRole.name,
          description: seedRole.description,
          isSystem: seedRole.isSystem,
        })
        .onConflictDoNothing()
        .returning({ id: roles.id });
      if (role) {
        const links = seedRole.permissionKeys
          .map((k) => permMap.get(k))
          .filter((id): id is string => !!id)
          .map((permissionId) => ({ roleId: role.id, permissionId }));
        if (links.length > 0) {
          await db.insert(rolePermissions).values(links).onConflictDoNothing();
        }
      }
    }

    const allRoles = await db.select({ id: roles.id, key: roles.key }).from(roles);
    const roleByKey = new Map(allRoles.map((r) => [r.key, r.id]));
    const userRoleGrants = TEST_ACCOUNTS.map((acc) => ({
      userId: acc.id,
      roleKey: acc.role,
    }));
    const grants = userRoleGrants
      .map((g) => ({ userId: g.userId, roleId: roleByKey.get(g.roleKey) }))
      .filter((g): g is { userId: string; roleId: string } => !!g.roleId);
    if (grants.length > 0) {
      await db.insert(userRoles).values(grants).onConflictDoNothing();
      console.log(`seeded ${grants.length} user_roles grants`);
    }
  }

  // 6. Feature flags — materialise the registry (H-10) so the admin toggle list
  // and the server-side gate read real rows instead of code defaults. Idempotent:
  // only keys missing from the table are inserted, never overwriting an
  // operator's override.
  {
    const { syncFeatureFlagRegistry } = await import("@/core/config/feature-flags-db");
    const created = await syncFeatureFlagRegistry();
    console.log(`seeded feature flags: ${created} new row(s) from the registry`);
  }

  // 7. Profile-completion scores — computed, never seeded (see step 3a).
  // Runs LAST because the formula reads bio, skills, avatar, portfolio,
  // certificates, pricing, work hours and verification status: every one of
  // those rows must already exist for the number to mean anything. Reuses the
  // same writer the profile PATCH, document review and portfolio write paths
  // use, so a seeded profile and a real profile cannot disagree.
  {
    const { refreshProfileCompletionScore } = await import(
      "@/core/specialist/profileCompletion-db"
    );
    const allProfiles = await db
      .select({ id: specialistProfiles.id })
      .from(specialistProfiles);
    let refreshed = 0;
    for (const row of allProfiles) {
      const score = await refreshProfileCompletionScore(db, row.id);
      if (score !== null) refreshed++;
    }
    console.log(
      `recomputed profile_completion_score for ${refreshed}/${allProfiles.length} specialist profile(s)`
    );
  }

  console.log("DB seed complete — secure, idempotent, production-safe");
  process.exit(0);
}

main().catch((err) => {
  console.error("DB seed failed:", err);
  process.exit(1);
});
