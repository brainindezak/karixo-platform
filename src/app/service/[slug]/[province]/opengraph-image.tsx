import { getServiceLocationSeoData } from "@/services/seo/serviceSeo";
import { renderServiceShareImage } from "@/core/og/serviceShareImage";
import { SPECIALTY_BY_SLUG } from "@/db/taxonomy";
import { PROVINCE_BY_SLUG } from "@/db/geography";

export const runtime = "nodejs";
export const alt = "سفارش آنلاین خدمات در استان شما | کاریکسو";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function ServiceLocationOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string; province: string }>;
}) {
  const { slug, province } = await params;
  let serviceName: string | undefined;
  let categoryName: string | undefined;
  let provinceName: string | undefined;
  let supplyCount: number | undefined;

  try {
    const data = await getServiceLocationSeoData(slug, province);
    if (data) {
      serviceName = data.specialty.name;
      categoryName = data.specialty.categoryName;
      provinceName = data.province.name;
      supplyCount = data.locationSupplyCount;
    } else {
      const sp = SPECIALTY_BY_SLUG.get(slug);
      if (sp) {
        serviceName = sp.name;
        categoryName = sp.categoryName;
      }
      const prov = PROVINCE_BY_SLUG.get(province);
      if (prov) {
        provinceName = prov.name;
      }
    }
  } catch {
    // ignore
  }

  return renderServiceShareImage({
    serviceName: serviceName ?? "خدمات کاریکسو",
    categoryName,
    provinceName,
    supplyCount,
  });
}
