import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  getServiceLocationSeoData,
  serviceLocationUrl,
  getIndexableServiceMatrix,
} from "@/services/seo/serviceSeo";
import {
  serviceLocationTitle,
  serviceLocationDescription,
  serviceLocationFaq,
} from "@/services/seo/seoCopy";
import { breadcrumbLd, serviceLd, faqLd, itemListLd } from "@/services/seo/jsonLd";
import { ServiceLocationSeoPageBody } from "@/components/seo/ServiceSeoPage";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

export const revalidate = 3600;
export const dynamicParams = true;

// Only PRERENDER combos that genuinely have supply — never the blind matrix.
export async function generateStaticParams() {
  try {
    const matrix = await getIndexableServiceMatrix();
    const params: { slug: string; province: string }[] = [];
    for (const entry of matrix) {
      for (const province of entry.provinceSlugs) {
        params.push({ slug: entry.slug, province });
      }
    }
    return params.slice(0, 500);
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; province: string }>;
}): Promise<Metadata> {
  const { slug, province } = await params;
  const data = await getServiceLocationSeoData(slug, province);
  if (!data) {
    return { title: "صفحه یافت نشد | کاریکسو", robots: { index: false, follow: false } };
  }
  const { specialty, province: prov } = data;
  const title = serviceLocationTitle(specialty, prov.name);
  const description = serviceLocationDescription(specialty, prov.name, data.locationSupplyCount);
  const url = serviceLocationUrl(specialty.slug, prov.slug);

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
      // og:image is intentionally NOT set here so Next.js auto-resolves to
      // the dynamic `opengraph-image.tsx` route for this page (a per-service
      // 1200×630 PNG with the actual service + province name on it).
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      // Twitter also falls back to the dynamic opengraph-image.tsx render.
    },
    // GATE: index only when this EXACT province has genuine supply.
    robots: data.locationIndexable
      ? { index: true, follow: true }
      : { index: false, follow: true },
  };
}

export default async function ServiceLocationPage({
  params,
}: {
  params: Promise<{ slug: string; province: string }>;
}) {
  const { slug, province } = await params;
  const data = await getServiceLocationSeoData(slug, province);
  if (!data) notFound();

  const { specialty, province: prov } = data;
  const url = serviceLocationUrl(specialty.slug, prov.slug);
  const description = serviceLocationDescription(specialty, prov.name, data.locationSupplyCount);
  const faq = serviceLocationFaq(specialty, prov.name, data.locationSupplyCount);

  const breadcrumb = breadcrumbLd([
    { name: "خانه", url: baseUrl },
    { name: "خدمات", url: `${baseUrl}/services` },
    { name: specialty.name, url: `${baseUrl}/service/${specialty.slug}` },
    { name: prov.name, url },
  ]);
  const service = serviceLd({
    specialty,
    url,
    description,
    areaServedName: prov.name,
    providerCount: data.locationSupplyCount,
  });
  const faqJson = faqLd(faq);
  const specialistsList =
    data.locationSpecialists.length > 0
      ? itemListLd({
          name: `متخصصان ${specialty.name} در ${prov.name}`,
          items: data.locationSpecialists.map((s) => ({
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
      <ServiceLocationSeoPageBody data={data} />
    </>
  );
}
