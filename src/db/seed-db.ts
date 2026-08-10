// ─── KARIXO DATABASE SEED ──────────────────────────────────────────────────
// Seeds the PostgreSQL database with the application's demo identities and
// the demo Request/Offer slice, preserving the exact string IDs the app uses
// (usr_client_1, spc_001, req_001, off_001, slug categories/geography).
//
// Idempotent: safe to re-run (upserts via onConflictDoNothing).
// Run with: npx tsx src/db/seed-db.ts
//
// Note: provinces/cities/categories/services are also seeded by GET /api/seed;
// this script seeds the identity + request/offer slice and the specific
// services the demo requests reference.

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
  offers,
  conversations,
  messages,
  roles,
  permissions,
  rolePermissions,
  userRoles,
} from "./schema";
import { RBAC_DEFAULT_PERMISSIONS, RBAC_DEFAULT_ROLES } from "./rbacSeed";

type NewUser = typeof users.$inferInsert;
type NewRequest = typeof requests.$inferInsert;
type NewOffer = typeof offers.$inferInsert;
import { TEST_ACCOUNTS } from "@/core/dev/testAccounts";
import { PROVINCES } from "./geography";
import { CATEGORIES } from "./taxonomy";

async function main() {
  // ── Users (exact app identities, including underscore ids) ────────────────
  const userRows: NewUser[] = TEST_ACCOUNTS.map((a) => ({
    id: a.id,
    phone: a.phone,
    firstName: a.firstName,
    lastName: a.lastName,
    role: a.role,
    isActive: true,
    isVerified: a.role === "specialist" ? false : true,
  }));
  // Demo specialists referenced by the seeded offers (already used by the
  // mock chat data as usr_spc_2 / usr_spc_3 participants).
  userRows.push(
    { id: "usr_spc_2", phone: "09120000002", firstName: "مهدی", lastName: "کریمی", role: "specialist", isActive: true, isVerified: false },
    { id: "usr_spc_4", phone: "09120000004", firstName: "امیر", lastName: "حسینی", role: "specialist", isActive: true, isVerified: false },
    { id: "usr_spc_5", phone: "09120000005", firstName: "سعید", lastName: "مرادی", role: "specialist", isActive: true, isVerified: false }
  );
  await db.insert(users).values(userRows).onConflictDoNothing();
  console.log(`seeded ${userRows.length} users`);

  // ── Client profile ─────────────────────────────────────────────────────────
  await db
    .insert(clientProfiles)
    .values({ id: "cli_001", userId: "usr_client_1" })
    .onConflictDoNothing();
  console.log("seeded client profile cli_001");

  // ── Specialist profiles (spc_001 is the demo specialist bound to the demo user) ──
  const specRows = [
    {
      id: "spc_001",
      userId: "usr_specialist_1",
      verificationStatus: "approved" as const,
      isAvailable: true,
      bio: "متخصص با تجربه در تعمیر و نصب انواع کولر گازی و آبی، دارای گارانتی معتبر.",
      experienceYears: 10,
      rating: "4.7",
      totalReviews: 128,
      completedJobs: 230,
      responseTimeMinutes: 15,
      skills: ["تعمیر کولر گازی", "تعمیر کولر آبی", "نصب کولر", "شارژ گاز", "سرویس دوره‌ای"],
    },
    {
      id: "spc_002",
      userId: "usr_spc_2",
      verificationStatus: "approved" as const,
      isAvailable: true,
      bio: "خدمات نظافتی حرفه‌ای منزل و اداری با تیم مجرب و تجهیزات کامل.",
      experienceYears: 8,
      rating: "4.9",
      totalReviews: 210,
      completedJobs: 560,
      responseTimeMinutes: 20,
      skills: ["نظافت منزل", "نظافت اداری", "قالیشویی", "پرده‌شویی"],
    },
    {
      id: "spc_004",
      userId: "usr_spc_4",
      verificationStatus: "approved" as const,
      isAvailable: true,
      bio: "متخصص تعمیرات موبایل و لپ‌تاپ با قطعات اورجینال و گارانتی.",
      experienceYears: 6,
      rating: "4.3",
      totalReviews: 95,
      completedJobs: 142,
      responseTimeMinutes: 30,
      skills: ["تعمیر موبایل", "تعمیر لپ‌تاپ", "تعویض صفحه", "تعویض باتری"],
    },
    {
      id: "spc_005",
      userId: "usr_spc_5",
      verificationStatus: "approved" as const,
      isAvailable: true,
      bio: "نقاشی ساختمان و بازسازی با کیفیت بالا و ضمانت کتبی.",
      experienceYears: 12,
      rating: "4.2",
      totalReviews: 60,
      completedJobs: 45,
      responseTimeMinutes: 45,
      skills: ["نقاشی ساختمان", "بازسازی", "کاغذ دیواری", "آب‌بندی"],
    },
  ];
  await db
    .insert(specialistProfiles)
    .values(specRows)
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
      },
    });
  console.log(`seeded ${specRows.length} specialist profiles`);

  // ── Geography (slug ids) ───────────────────────────────────────────────────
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

  // ── Categories (slug ids) ──────────────────────────────────────────────────
  const categoryRows = CATEGORIES.map((c, i) => ({
    id: c.slug,
    name: c.name,
    slug: c.slug,
    icon: c.icon,
    sortOrder: i,
  }));
  await db.insert(categories).values(categoryRows).onConflictDoNothing();
  console.log(`seeded ${categoryRows.length} categories`);

  // ── Services referenced by the demo requests ──────────────────────────────
  const serviceRows = [
    { id: "svc_ac_repair", categoryId: "facilities", name: "تعمیر کولر گازی", slug: "ac-repair" },
    { id: "svc_home_cleaning", categoryId: "cleaning", name: "نظافت منزل", slug: "home-cleaning" },
    { id: "svc_mobile_repair", categoryId: "digital", name: "تعمیر موبایل", slug: "mobile-repair" },
  ];
  await db.insert(services).values(serviceRows).onConflictDoNothing();
  console.log(`seeded ${serviceRows.length} services`);

  // ── Demo requests (same data as the former in-memory store) ───────────────
  const requestRows: NewRequest[] = [
    {
      id: "req_001",
      clientId: "cli_001",
      userId: "usr_client_1",
      categoryId: "facilities",
      serviceId: "svc_ac_repair",
      provinceId: "tehran",
      cityId: "tehran-city-0",
      title: "تعمیر کولر گازی در تهران",
      description:
        "کولر گازی ال‌جی ۲۴۰۰۰ سرمایش ندارد. نیاز به شارژ گاز و سرویس کامل دارد. کولر روی دیوار طبقه دوم نصب شده و دسترسی از پشت‌بام امکان‌پذیر است.",
      address: "تهران، خیابان ولیعصر، پلاک ۱۲۳",
      budgetMin: "200000",
      budgetMax: "500000",
      status: "waiting_for_offers",
      isUrgent: true,
      preferredDate: new Date(Date.now() + 86400000),
      createdAt: new Date(Date.now() - 3600000),
    },
    {
      id: "req_002",
      clientId: "cli_001",
      userId: "usr_client_1",
      categoryId: "cleaning",
      serviceId: "svc_home_cleaning",
      provinceId: "alborz",
      cityId: "karaj-0",
      title: "نظافت منزل ۱۲۰ متری در کرج",
      description:
        "نظافت کامل منزل شامل اتاق‌ها، آشپزخانه، حمام و سرویس بهداشتی. ترجیحا با مواد شوینده باکیفیت.",
      address: "کرج، فردیس، خیابان اصلی",
      budgetMin: "300000",
      budgetMax: "600000",
      status: "offers_received",
      isUrgent: false,
      createdAt: new Date(Date.now() - 86400000),
    },
    {
      id: "req_003",
      clientId: "cli_001",
      userId: "usr_client_1",
      categoryId: "digital",
      serviceId: "svc_mobile_repair",
      provinceId: "tehran",
      cityId: "tehran-city-0",
      title: "تعمیر موبایل شیائومی",
      description: "صفحه نمایش گوشی شکسته و نیاز به تعویض دارد. مدل Redmi Note 12.",
      budgetMin: "800000",
      budgetMax: "1500000",
      status: "specialist_selected",
      selectedSpecialistId: "spc_001",
      selectedOfferId: "off_005",
      isUrgent: false,
      createdAt: new Date(Date.now() - 172800000),
    },
  ];
  await db.insert(requests).values(requestRows).onConflictDoNothing();
  console.log(`seeded ${requestRows.length} demo requests`);

  // ── Demo offers (same data as the former in-memory store, made coherent) ──
  const offerRows: NewOffer[] = [
    {
      id: "off_001",
      requestId: "req_001",
      specialistId: "spc_001",
      userId: "usr_specialist_1",
      price: "350000",
      estimatedDays: 1,
      description: "سرویس کامل کولر گازی شامل شارژ گاز، شستشوی پنل و کندانسور، بررسی کامل فنی. ۶ ماه گارانتی.",
      status: "pending",
      createdAt: new Date(Date.now() - 1800000),
    },
    {
      id: "off_002",
      requestId: "req_001",
      specialistId: "spc_004",
      userId: "usr_spc_4",
      price: "280000",
      estimatedDays: 1,
      description: "شارژ گاز و سرویس کولر گازی. یک سال گارانتی تعویض قطعات.",
      status: "pending",
      createdAt: new Date(Date.now() - 900000),
    },
    {
      id: "off_003",
      requestId: "req_001",
      specialistId: "spc_005",
      userId: "usr_spc_5",
      price: "420000",
      estimatedDays: 1,
      description: "سرویس تخصصی کولر گازی با قطعات اصلی. شامل تست کامل، شارژ گاز، شستشوی کامل. ارسال سریع.",
      status: "pending",
      createdAt: new Date(Date.now() - 600000),
    },
    {
      id: "off_004",
      requestId: "req_002",
      specialistId: "spc_002",
      userId: "usr_spc_2",
      price: "450000",
      estimatedDays: 1,
      description: "نظافت کامل منزل با مواد شوینده باکیفیت. تیم ۲ نفره. شامل نظافت آشپزخانه، سرویس‌ها، اتاق‌ها و پذیرایی.",
      status: "pending",
      createdAt: new Date(Date.now() - 3600000),
    },
    {
      id: "off_005",
      requestId: "req_003",
      specialistId: "spc_001",
      userId: "usr_specialist_1",
      price: "950000",
      estimatedDays: 2,
      description: "تعویض کامل صفحه نمایش با قطعه اورجینال و گارانتی ۳ ماهه.",
      status: "accepted",
      createdAt: new Date(Date.now() - 86400000),
    },
  ];
  await db.insert(offers).values(offerRows).onConflictDoNothing();
  console.log(`seeded ${offerRows.length} demo offers`);

  // ── Demo conversations (one per demo request, participants from lifecycle) ──
  const conversationRows = [
    { id: "conv_req_001", requestId: "req_001", customerId: "usr_client_1", specialistId: "spc_001", status: "active", participantIds: ["usr_client_1", "usr_specialist_1"] },
    { id: "conv_req_002", requestId: "req_002", customerId: "usr_client_1", specialistId: "spc_002", status: "active", participantIds: ["usr_client_1", "usr_spc_2"] },
    { id: "conv_req_003", requestId: "req_003", customerId: "usr_client_1", specialistId: "spc_001", status: "active", participantIds: ["usr_client_1", "usr_specialist_1"] },
  ];
  await db.insert(conversations).values(conversationRows).onConflictDoNothing();
  console.log(`seeded ${conversationRows.length} demo conversations`);

  // ── Demo messages (same content as the former in-memory chat) ──
  const messageRows = [
    { conversationId: "conv_req_001", senderId: "usr_specialist_1", content: "سلام، درخواست شما رو دیدم. چند سوال دارم.", isRead: true, createdAt: new Date(Date.now() - 7200000) },
    { conversationId: "conv_req_001", senderId: "usr_client_1", content: "سلام، بفرمایید", isRead: true, createdAt: new Date(Date.now() - 7000000) },
    { conversationId: "conv_req_001", senderId: "usr_specialist_1", content: "کولر شما چند سال کار کرده؟", isRead: true, createdAt: new Date(Date.now() - 6900000) },
    { conversationId: "conv_req_001", senderId: "usr_client_1", content: "حدود ۵ سال میشه", isRead: true, createdAt: new Date(Date.now() - 6800000) },
    { conversationId: "conv_req_001", senderId: "usr_specialist_1", content: "خب، احتمالا نیاز به شارژ گاز و سرویس کامل داره. ۳۵۰ تومن تمام شده و ۶ ماه گارانتی دارم", isRead: true, createdAt: new Date(Date.now() - 6700000) },
    { conversationId: "conv_req_001", senderId: "usr_client_1", content: "خیلی خوبه. کی می‌تونید بیایید؟", isRead: true, createdAt: new Date(Date.now() - 900000) },
    { conversationId: "conv_req_001", senderId: "usr_specialist_1", content: "بله، فردا ساعت ۱۰ صبح خدمتتون میرسم", isRead: false, createdAt: new Date(Date.now() - 300000) },
    { conversationId: "conv_req_002", senderId: "usr_spc_2", content: "سلام، متراژ منزل چقدر بود؟", isRead: true, createdAt: new Date(Date.now() - 10000000) },
    { conversationId: "conv_req_002", senderId: "usr_client_1", content: "۱۲۰ متر", isRead: true, createdAt: new Date(Date.now() - 9000000) },
    { conversationId: "conv_req_002", senderId: "usr_spc_2", content: "قیمت نهایی چقدر میشه؟", isRead: true, createdAt: new Date(Date.now() - 3600000) },
    { conversationId: "conv_req_003", senderId: "usr_specialist_1", content: "گوشی شما آماده تحویل هست", isRead: true, createdAt: new Date(Date.now() - 172800000) },
    { conversationId: "conv_req_003", senderId: "usr_client_1", content: "ممنون، الان میام", isRead: true, createdAt: new Date(Date.now() - 90000000) },
    { conversationId: "conv_req_003", senderId: "usr_specialist_1", content: "گوشی رو تحویل دادم. با تشکر", isRead: true, createdAt: new Date(Date.now() - 86400000) },
  ];
  await db.insert(messages).values(messageRows).onConflictDoNothing();
  console.log(`seeded ${messageRows.length} demo messages`);

  // ── Enterprise RBAC: bootstrap roles + permissions, then grant demo users ──
  // The admin panel normally bootstraps these lazily; seeding them makes the
  // database reproducible without a prior admin/roles call.
  const permRows = await db
    .insert(permissions)
    .values(RBAC_DEFAULT_PERMISSIONS)
    .onConflictDoNothing()
    .returning({ id: permissions.id, key: permissions.key });
  const permIdByKey = new Map(permRows.map((p) => [p.key, p.id]));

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
        .map((k) => permIdByKey.get(k))
        .filter((id): id is string => !!id)
        .map((permissionId) => ({ roleId: role.id, permissionId }));
      if (links.length > 0) {
        await db.insert(rolePermissions).values(links).onConflictDoNothing();
      }
    }
  }
  console.log(`seeded ${RBAC_DEFAULT_PERMISSIONS.length} permissions, ${RBAC_DEFAULT_ROLES.length} roles`);

  // Maps the app's demo users to the seeded role records so permission
  // evaluation has concrete data (built-in enum-role permissions still apply).
  const allRoles = await db.select({ id: roles.id, key: roles.key }).from(roles);
  const roleByKey = new Map(allRoles.map((r) => [r.key, r.id]));
  const userRoleGrants: Array<{ userId: string; roleKey: string }> = [
    { userId: "usr_client_1", roleKey: "client" },
    { userId: "usr_specialist_1", roleKey: "specialist" },
    { userId: "usr_admin_1", roleKey: "admin" },
    { userId: "usr_superadmin_1", roleKey: "super_admin" },
    { userId: "usr_support_1", roleKey: "support_agent" },
    { userId: "usr_moderator_1", roleKey: "moderator" },
    { userId: "usr_finance_1", roleKey: "financial_manager" },
  ];
  const grants = userRoleGrants
    .map((g) => ({ userId: g.userId, roleId: roleByKey.get(g.roleKey) }))
    .filter((g): g is { userId: string; roleId: string } => !!g.roleId);
  if (grants.length > 0) {
    await db.insert(userRoles).values(grants).onConflictDoNothing();
    console.log(`seeded ${grants.length} user_roles grants`);
  }

  console.log("DB seed complete.");
  process.exit(0);
}

main().catch((err) => {
  console.error("DB seed failed:", err);
  process.exit(1);
});
