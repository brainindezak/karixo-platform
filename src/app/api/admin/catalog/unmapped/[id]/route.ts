import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  services,
  specialistServices,
  specialistSkillsUnmapped,
  specialistProfiles,
  serviceBookingConfigs,
} from "@/db/schema";
import { withStaffAccess } from "../../../../_lib/authorization";
import { logActivity } from "../../../../_lib/activity";
import { ensureQualificationRows } from "@/core/trust/qualification-db";
import { isIdentityApproved } from "@/core/trust/qualification";
import { checkSelectableServices } from "@/db/catalog";
import { safeServiceErrorCode } from "@/core/observability/error-code";

// ─── ADMIN: RESOLVE ONE UNMAPPED LEGACY SKILL ─────────────────────────────
// PATCH /api/admin/catalog/unmapped/[id]
//   { action: "map", serviceId, note? }  → claim that service for the
//                                          specialist (activates the
//                                          specialist_services row, ensures a
//                                          qualification row, marks mapped)
//   { action: "discard", note? }         → no claim made; entry preserved as
//                                          discarded (history kept forever)

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withStaffAccess(req, "admin.services.manage", async (staff) => {
  const { id } = await params;
  const [entry] = await db
    .select()
    .from(specialistSkillsUnmapped)
    .where(eq(specialistSkillsUnmapped.id, id))
    .limit(1);
  if (!entry) {
    return NextResponse.json({ error: "NOT_FOUND", message: "مورد یافت نشد" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const action = String(body.action ?? "");
    const note = body.note ? String(body.note).trim().slice(0, 500) : null;

    if (action === "discard") {
      await db
        .update(specialistSkillsUnmapped)
        .set({
          status: "discarded",
          reviewNote: note,
          reviewedBy: staff.ctx.user.id,
          reviewedAt: new Date(),
        })
        .where(eq(specialistSkillsUnmapped.id, id));
      await logActivity({
        userId: staff.ctx.user.id,
        action: "unmapped_skill_discarded",
        entityType: "specialist_skills_unmapped",
        entityId: id,
        metadata: { rawSkill: entry.rawSkill, specialistId: entry.specialistId, note },
      });
      return NextResponse.json({ success: true, message: "مورد رد شد (سابقه حفظ شد)" });
    }

    if (action !== "map") {
      return NextResponse.json({ error: "VALIDATION_ERROR", message: "عملیات باید map یا discard باشد" }, { status: 400 });
    }

    const serviceId = String(body.serviceId ?? "").trim();
    const [service] = await db
      .select({ id: services.id, name: services.name, isActive: services.isActive })
      .from(services)
      .where(eq(services.id, serviceId))
      .limit(1);
    if (!service) {
      return NextResponse.json({ error: "NOT_FOUND", message: "خدمت یافت نشد" }, { status: 404 });
    }

    const mapping = await db.transaction(async (tx) => {
      // Serialize admin mapping with the specialist's own primary-service
      // updates. Mapping an additional legacy skill never creates a second
      // active primary claim.
      const [lockedProfile] = await tx
        .select({
          id: specialistProfiles.id,
          verificationStatus: specialistProfiles.verificationStatus,
        })
        .from(specialistProfiles)
        .where(eq(specialistProfiles.id, entry.specialistId))
        .for("update")
        .limit(1);
      if (!lockedProfile) throw new Error("SPECIALIST_PROFILE_NOT_FOUND");

      const [activePrimary] = await tx
        .select({ serviceId: specialistServices.serviceId })
        .from(specialistServices)
        .where(and(
          eq(specialistServices.specialistId, entry.specialistId),
          eq(specialistServices.isActive, true),
        ))
        .limit(1);
      const targetIsSelectable = (await checkSelectableServices(tx, [service.id])).selectable.length === 1;
      const activePrimaryIsSelectable = activePrimary
        ? (await checkSelectableServices(tx, [activePrimary.serviceId])).selectable.length === 1
        : false;
      if (activePrimary && !activePrimaryIsSelectable) {
        await tx
          .update(specialistServices)
          .set({ isActive: false })
          .where(and(
            eq(specialistServices.specialistId, entry.specialistId),
            eq(specialistServices.serviceId, activePrimary.serviceId),
            eq(specialistServices.isActive, true),
          ));
        await tx
          .update(serviceBookingConfigs)
          .set({ isActive: false, updatedAt: new Date() })
          .where(and(
            eq(serviceBookingConfigs.specialistId, entry.specialistId),
            eq(serviceBookingConfigs.serviceId, activePrimary.serviceId),
            eq(serviceBookingConfigs.isActive, true),
          ));
      }
      const hasSelectableActivePrimary = Boolean(activePrimary && activePrimaryIsSelectable);
      const isPrimary = targetIsSelectable &&
        (!hasSelectableActivePrimary || activePrimary?.serviceId === service.id);

      // Explicitly name the least-privilege insert columns; a mapping while a
      // different primary exists is retained as inactive historical evidence.
      await tx.execute(sql`INSERT INTO public.specialist_services
        (specialist_id,service_id,is_active,subcategory_ids)
        VALUES (${entry.specialistId},${service.id},${isPrimary},ARRAY[]::text[])
        ON CONFLICT (specialist_id,service_id)
        DO UPDATE SET is_active=EXCLUDED.is_active`);
      if (!isPrimary) {
        await tx
          .update(serviceBookingConfigs)
          .set({ isActive: false, updatedAt: new Date() })
          .where(and(
            eq(serviceBookingConfigs.specialistId, entry.specialistId),
            eq(serviceBookingConfigs.serviceId, service.id),
            eq(serviceBookingConfigs.isActive, true),
          ));
      }
      await tx
        .update(specialistSkillsUnmapped)
        .set({
          status: "mapped",
          mappedServiceId: service.id,
          reviewNote: note,
          reviewedBy: staff.ctx.user.id,
          reviewedAt: new Date(),
        })
        .where(eq(specialistSkillsUnmapped.id, id));
      // Keep the derived display cache (profile.skills) in sync with reality.
      const activeNames = await tx
        .select({ name: services.name })
        .from(specialistServices)
        .innerJoin(services, eq(specialistServices.serviceId, services.id))
        .where(and(eq(specialistServices.specialistId, entry.specialistId), eq(specialistServices.isActive, true)));
      await tx
        .update(specialistProfiles)
        .set({ skills: [...new Set(activeNames.map((r) => r.name))] })
        .where(eq(specialistProfiles.id, entry.specialistId));
      await ensureQualificationRows(tx, {
        specialistId: entry.specialistId,
        identityApproved: isIdentityApproved(lockedProfile.verificationStatus),
        serviceIds: [service.id],
      });
      return {
        isPrimary,
        isSelectable: targetIsSelectable,
        hasActivePrimary: hasSelectableActivePrimary || isPrimary,
      };
    });

    await logActivity({
      userId: staff.ctx.user.id,
      action: "unmapped_skill_mapped",
      entityType: "specialist_skills_unmapped",
      entityId: id,
      metadata: { rawSkill: entry.rawSkill, serviceId: service.id, specialistId: entry.specialistId, note },
    });

    return NextResponse.json({
      success: true,
      message: mapping.isPrimary
        ? "به خدمت اصلی رسمی متصل شد"
        : !mapping.isSelectable
          ? mapping.hasActivePrimary
            ? "مهارت نگاشت شد؛ این خدمت در مسیر فعال کاتالوگ نیست و خدمت اصلی فعلی حفظ شد"
            : "مهارت نگاشت شد؛ این خدمت از کاتالوگ فعال قابل‌انتخاب نیست، یک خدمت اصلی فعال انتخاب کنید"
          : mapping.hasActivePrimary
            ? "مهارت به خدمت رسمی نگاشت شد؛ متخصص فقط یک خدمت اصلی فعال دارد و برای جایگزینی باید از صفحهٔ خدمت اصلی اقدام کند"
            : "مهارت نگاشت شد؛ برای ادامهٔ ثبت‌نام، یک خدمت اصلی فعال از کاتالوگ انتخاب کنید",
      data: {
        isPrimary: mapping.isPrimary,
        isSelectable: mapping.isSelectable,
        hasActivePrimary: mapping.hasActivePrimary,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "SPECIALIST_PROFILE_NOT_FOUND") {
      return NextResponse.json({ error: "NOT_FOUND", message: "پروفایل متخصص یافت نشد" }, { status: 404 });
    }
    console.error("[admin/catalog/unmapped] mapping failed", { code: safeServiceErrorCode(error) });
    return NextResponse.json({ error: "RESOLVE_ERROR", message: "خطا در ثبت تصمیم" }, { status: 500 });
  }
  });
}
