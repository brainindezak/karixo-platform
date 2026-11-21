import ServicesDirectory from "./ServicesDirectory";
import { PageSeo } from "@/components/seo/PageSeo";
import { publicPages } from "@/services/seo/publicPages";

export default function ServicesPage() {
  const page = publicPages.services;
  return <><PageSeo page={page} crumbs={[page]} /><ServicesDirectory /></>;
}
