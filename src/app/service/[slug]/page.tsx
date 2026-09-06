import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getServiceSeoData, serviceUrl, getIndexableServiceSlugs } from "@/services/seo/serviceSeo";
import {
  serviceTitle,
  serviceDescription,
  serviceFaq,
} from "@/services/seo/seoCopy";
import { breadcrumbLd, serviceLd, faqLd, itemListLd } from "@/services/seo/jsonLd";
import { ServiceSeoPageBody } from "@/components/seo/ServiceSeoPage";

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://karixo.ir";

// Static generation + hourly ISR: supply changes are picked up without a
// redeploy, but crawlers get a fast cached HTML response.
export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  const slugs = await getIndexableServiceSlugs(200);
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getServiceSeoData(slug);
  if (!data) {
    return { title: "خدمت یافت نشد | کاریکسو", robots: { index: false, follow: false } };
  }
  const { specialty } = data;
  const title = serviceTitle(specialty);
  const description = serviceDescription(specialty, data.supplyCount);
  const url = serviceUrl(specialty.slug);
  // INDEXABILITY GATE: only index when there is genuine public supply.
  const index = data.indexable;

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
      // og:image intentionally NOT set — Next.js resolves to the dynamic
      // `opengraph-image.tsx` render for this exact service slug.
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    robots: index
      ? { index: true, follow: true }
      : { index: false, follow: true },
  };
}

export default async function ServicePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getServiceSeoData(slug);
  if (!data) notFound();

  const { specialty } = data;
  const url = serviceUrl(specialty.slug);
  const description = serviceDescription(specialty, data.supplyCount);
  const faq = serviceFaq(specialty, data.supplyCount, data.locations.length);

  const breadcrumb = breadcrumbLd([
    { name: "خانه", url: baseUrl },
    { name: "خدمات", url: `${baseUrl}/services` },
    { name: specialty.categoryName, url: `${baseUrl}/services/${specialty.categorySlug}` },
    { name: specialty.name, url },
  ]);
  const service = serviceLd({ specialty, url, description, providerCount: data.supplyCount });
  const faqJson = faqLd(faq);
  const specialistsList =
    data.specialists.length > 0
      ? itemListLd({
          name: `متخصصان ${specialty.name}`,
          items: data.specialists.map((s) => ({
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
      <ServiceSeoPageBody data={data} />
    </>
  );
}
