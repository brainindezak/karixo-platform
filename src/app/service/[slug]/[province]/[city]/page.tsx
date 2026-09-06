import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getServiceCitySeoData,
  serviceCityUrl,
  getIndexableServiceMatrix,
} from "@/services/seo/serviceSeo";
import {
  serviceCityTitle,
  serviceCityDescription,
  serviceCityFaq,
} from "@/services/seo/seoCopy";
import { breadcrumbLd, serviceLd, faqLd, itemListLd } from "@/services/seo/jsonLd";
import { ServiceCitySeoPageBody } from "@/components/seo/ServiceSeoPage";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const revalidate = 3600;
export const dynamicParams = true;

// Only PRERENDER service×city combos that genuinely have city-level supply —
// never the blind service×city matrix.
export async function generateStaticParams() {
  try {
    const matrix = await getIndexableServiceMatrix();
    const params: { slug: string; province: string; city: string }[] = [];
    for (const entry of matrix) {
      for (const c of entry.cities) {
        params.push({ slug: entry.slug, province: c.provinceSlug, city: c.citySlug });
      }
    }
    return params.slice(0, 1000);
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; province: string; city: string }>;
}): Promise<Metadata> {
  const { slug, province, city } = await params;
  const data = await getServiceCitySeoData(slug, province, city);
  if (!data) {
    return { title: { absolute: "صفحه یافت نشد | کاریکسو" }, robots: { index: false, follow: false } };
  }
  const { specialty, city: seoCity } = data;
  const title = serviceCityTitle(specialty, seoCity.name);
  const description = serviceCityDescription(specialty, seoCity.name, data.citySupplyCount);
  const url = serviceCityUrl(specialty.slug, data.provinceSlug, seoCity.slug);

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "website",
      siteName: "کاریکسو",
      locale: "fa_IR",
      // og:image intentionally NOT set — Next.js resolves to the per-service
      // dynamic `opengraph-image.tsx` render for this exact (service, city).
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    // GATE: index only when this EXACT city has genuine supply.
    robots: data.cityIndexable
      ? { index: true, follow: true }
      : { index: false, follow: true },
  };
}

export default async function ServiceCityPage({
  params,
}: {
  params: Promise<{ slug: string; province: string; city: string }>;
}) {
  const { slug, province, city } = await params;
  const data = await getServiceCitySeoData(slug, province, city);
  if (!data) notFound();

  const { specialty, city: seoCity, province: prov } = data;
  const url = serviceCityUrl(specialty.slug, data.provinceSlug, seoCity.slug);
  const description = serviceCityDescription(specialty, seoCity.name, data.citySupplyCount);
  const faq = serviceCityFaq(specialty, seoCity.name, data.citySupplyCount);

  const breadcrumb = breadcrumbLd([
    { name: "خانه", url: baseUrl },
    { name: "خدمات", url: `${baseUrl}/services` },
    { name: specialty.name, url: `${baseUrl}/service/${specialty.slug}` },
    { name: prov.name, url: `${baseUrl}/service/${specialty.slug}/${prov.slug}` },
    { name: seoCity.name, url },
  ]);
  const service = serviceLd({
    specialty,
    url,
    description,
    areaServedName: seoCity.name,
    areaServedType: "City",
    areaContainedInName: prov.name,
    providerCount: data.citySupplyCount,
  });
  const faqJson = faqLd(faq);
  const specialistsList =
    data.citySpecialists.length > 0
      ? itemListLd({
          name: `متخصصان ${specialty.name} در ${seoCity.name}`,
          items: data.citySpecialists.map((s) => ({
            name: s.fullName,
            url: `${baseUrl}/specialists/${s.id}`,
          })),
        })
      : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(service) }} />
      {faqJson && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJson) }} />
      )}
      {specialistsList && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(specialistsList) }} />
      )}
      <ServiceCitySeoPageBody data={data} />
    </>
  );
}
