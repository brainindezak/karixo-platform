// ─── KARIXO DATABASE SEED — SECURE DEVELOPMENT TEST ACCOUNTS ─────────────
// Seeds the PostgreSQL database with the 5 new development test accounts
// and demo data. Idempotent, safe to re-run, production-safe.

import { db } from "./index";
import { sql } from "drizzle-orm";
import {
  users,
  clientProfiles,
  specialistProfiles,
  provinces,
  cities,
  categories,
  services,
  requests,
  roles,
  permissions,
  rolePermissions,
  userRoles,
} from "./schema";
import { RBAC_DEFAULT_PERMISSIONS, RBAC_DEFAULT_ROLES } from "./rbacSeed";

type NewUser = typeof users.$inferInsert;
type NewRequest = typeof requests.$inferInsert;
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { PROVINCES } from "./geography";
import { CATEGORIES } from "./taxonomy";

async function main() {
  const isProd = process.env.NODE_ENV === "production";
  const allowTestSeed = process.env.ALLOW_TEST_SEED === "true" || process.env.NEXT_PUBLIC_USE_MOCK_API === "true";

  console.log(`Seeding in ${isProd ? "production (with ALLOW_TEST_SEED)" : "development/preview"} mode`);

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

  // 2. Categories & Services
  const categoryRows = CATEGORIES.map((c, i) => ({
    id: c.slug,
    name: c.name,
    slug: c.slug,
    icon: c.icon,
    sortOrder: i,
  }));
  await db.insert(categories).values(categoryRows).onConflictDoNothing();
  console.log(`seeded ${categoryRows.length} categories`);

  const serviceRows = [
    { id: "svc_ac_repair", categoryId: "facilities", name: "تعمیر کولر گازی", slug: "ac-repair" },
    { id: "svc_home_cleaning", categoryId: "cleaning", name: "نظافت منزل", slug: "home-cleaning" },
    { id: "svc_mobile_repair", categoryId: "digital", name: "تعمیر موبایل", slug: "mobile-repair" },
  ];
  await db.insert(services).values(serviceRows).onConflictDoNothing();
  console.log(`seeded ${serviceRows.length} services`);

  // 3. Users — 5 test accounts
  if (!isProd || allowTestSeed) {
    const userRows: NewUser[] = TEST_ACCOUNTS.map((a) => ({
      id: a.id,
      phone: a.phone,
      firstName: a.firstName,
      lastName: a.lastName,
      role: a.role,
      isActive: true,
      isVerified: a.role !== "specialist" ? true : a.verificationStatus === "verified",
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
        profileCompletionScore: 95,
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
        profileCompletionScore: 45,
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

  console.log("DB seed complete — secure, idempotent, production-safe");
  process.exit(0);
}

main().catch((err) => {
  console.error("DB seed failed:", err);
  process.exit(1);
});
