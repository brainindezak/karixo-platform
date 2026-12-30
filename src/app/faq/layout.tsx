import type { ReactNode } from "react";
import { pageMetadata } from "@/services/seo/metadata";
import { publicPages } from "@/services/seo/publicPages";
import { JsonLd, PageSeo } from "@/components/seo/PageSeo";
import { faqLd } from "@/services/seo/jsonLd";
import { FAQ_ITEMS } from "./faqData";

const page = publicPages.faq;
export const metadata = pageMetadata({ ...page, dynamicImage: false });

export default function Layout({ children }: { children: ReactNode }) {
  // FAQPage schema is generated from the exact Q&A the client accordion
  // renders (shared faqData), and the accordion keeps every answer in the
  // initial HTML — collapsed by CSS, never removed from the DOM.
  return <><PageSeo page={page} crumbs={[page]} /><JsonLd data={faqLd(FAQ_ITEMS)} />{children}</>;
}
