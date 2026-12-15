import { siteOrigin } from "@/services/seo/site";
import { JsonLd, PageSeo } from "@/components/seo/PageSeo";
import { pageMetadata, type PageSeoInput } from "@/services/seo/metadata";
import { publicPages } from "@/services/seo/publicPages";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { resolveServiceSlug, getServiceSeoData } from "@/services/seo/serviceSeo";
import {
  serviceTitle,
  serviceDescription,
} from "@/services/seo/seoCopy";
import { serviceLd } from "@/services/seo/jsonLd";
import { ServiceSeoPageBody } from "@/components/seo/ServiceSeoPage";

// Service SEO data depends on live public supply, and PageSeo emits a request
// nonce. Cache data independently; never cache nonce-bearing HTML with ISR.
export const dynamic = "force-dynamic";

type Params = { slug: string };
type Props = { params: Promise<Params> };

async function load({ slug }: Params) {
  const specialty = await resolveServiceSlug(slug);
  if (!specialty) notFound();
  // Validate the exact geography before redirecting so invalid combinations
  // are 404 rather than redirect chains. Do not carry untrusted query strings.
  const data = await getServiceSeoData(specialty.slug);
  if (!data) notFound();
  if (slug !== specialty.slug) permanentRedirect(`/service/${specialty.slug}`);
  const page: PageSeoInput = { path: `/service/${specialty.slug}`, title: serviceTitle(specialty),
    description: serviceDescription(specialty, data.supplyCount), index: data.indexable, dynamicImage: true };
  return { data, page, specialty };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata((await load(await params)).page);
}

export default async function ServicePage({ params }: Props) {
  const { data, page, specialty } = await load(await params);
  const crumbs = [publicPages.services,
    { label: specialty.categoryName, path: `/services/${specialty.categorySlug}` as const },
    { label: specialty.name, path: page.path },
  ];
  return <>
    <PageSeo page={page} crumbs={crumbs} showTrail={false} />
    {page.index && <JsonLd data={serviceLd({ specialty, url: `${siteOrigin}${page.path}`, description: page.description,  })} />}
    <ServiceSeoPageBody data={data} />
  </>;
}
