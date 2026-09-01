import { NextResponse } from "next/server";
import { DEV_TOOLS_ENABLED } from "@/core/dev/devMode";
import { db } from "@/db";
import {
  provinces,
  cities,
  categories,
  services,
  systemSettings,
  featureFlags,
} from "@/db/schema";
import {
  SEED_PROVINCES,
  SEED_CITIES,
  SEED_SYSTEM_SETTINGS,
  SEED_FEATURE_FLAGS,
} from "@/db/seed";
import { buildTaxonomySeedRows } from "@/db/taxonomy-seed";
import { sql } from "drizzle-orm";

// Seeds initial data. Call GET /api/seed to populate the DB.
// Security pass: only reachable in development / explicit mock mode — a
// public re-seed must never be possible in production.
export async function GET() {
  if (!DEV_TOOLS_ENABLED) {
    return NextResponse.json(
      { error: "NOT_FOUND", message: "یافت نشد" },
      { status: 404 }
    );
  }
  try {
    const results: Record<string, number> = {};

    // Check existing provinces
    const existingProvinces = await db.select({ id: provinces.id }).from(provinces).limit(1);
    if (existingProvinces.length === 0) {
      const insertedProvinces = await db
        .insert(provinces)
        .values(
          SEED_PROVINCES.map((p) => ({
            // id = slug: the app's geography identity domain is slug-based.
            id: p.slug,
            name: p.name,
            slug: p.slug,
            sortOrder: p.sortOrder,
          }))
        )
        .returning({ id: provinces.id, slug: provinces.slug });
      results.provinces = insertedProvinces.length;

      // Insert cities
      const cityRows: Array<{ id: string; provinceId: string; name: string; slug: string; sortOrder: number }> = [];
      insertedProvinces.forEach((p, pi) => {
        const cityList = SEED_CITIES[p.slug] || [];
        cityList.forEach((cityName, ci) => {
          cityRows.push({
            id: `${p.slug}-${ci}`,
            provinceId: p.id,
            name: cityName,
            slug: `${p.slug}-${ci}`,
            sortOrder: ci,
          });
        });
      });
      if (cityRows.length > 0) {
        await db.insert(cities).values(cityRows);
        results.cities = cityRows.length;
      }
    }

    // Check existing categories — seed the FULL taxonomy mirror (25 top +
    // 100 subcategory rows with parent_id + 901 services). Same builder as
    // seed-db.ts: one source of truth (taxonomy.ts), zero hand-maintained rows.
    const existingCats = await db.select({ id: categories.id }).from(categories).limit(1);
    if (existingCats.length === 0) {
      const { categoryRows, serviceRows } = buildTaxonomySeedRows();
      await db.insert(categories).values(categoryRows).onConflictDoNothing();
      results.categories = categoryRows.length;
      if (serviceRows.length > 0) {
        await db.insert(services).values(serviceRows).onConflictDoNothing();
        results.services = serviceRows.length;
      }
    }

    // System settings
    const existingSettings = await db.select({ id: systemSettings.id }).from(systemSettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(systemSettings).values(
        SEED_SYSTEM_SETTINGS.map((s) => ({
          key: s.key,
          value: s.value as unknown,
          description: s.description,
          category: s.category,
        }))
      );
      results.settings = SEED_SYSTEM_SETTINGS.length;
    }

    // Feature flags
    const existingFlags = await db.select({ id: featureFlags.id }).from(featureFlags).limit(1);
    if (existingFlags.length === 0) {
      await db.insert(featureFlags).values(
        SEED_FEATURE_FLAGS.map((f) => ({
          key: f.key,
          enabled: f.enabled,
          description: f.description,
        }))
      );
      results.featureFlags = SEED_FEATURE_FLAGS.length;
    }

    return NextResponse.json({
      success: true,
      message: "داده‌های اولیه با موفقیت وارد شدند",
      data: results,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        error: "SEED_ERROR",
        message: err instanceof Error ? err.message : "خطا در وارد کردن داده‌های اولیه",
      },
      { status: 500 }
    );
  }
}
