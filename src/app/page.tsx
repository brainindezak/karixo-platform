import { pageMetadata } from "@/services/seo/metadata";
import { publicPages } from "@/services/seo/publicPages";
import { PageSeo } from "@/components/seo/PageSeo";
import HomeClient from "@/components/landing/HomeClient";
import { getPublicCatalogTree } from "@/services/catalog/publicCatalogCache";

export const metadata = pageMetadata({ ...publicPages.home, dynamicImage: true });
// The root nonce CSP keeps HTML request-rendered. Cache the public DB projection
// independently; never trade fresh CSP/HTML nonce alignment for page ISR.

export default async function HomePage() {
  let featuredCategories: {
    slug: string;
    name: string;
    icon: string;
    subcategoryCount: number;
  }[] = [];
  try {
    const tree = await getPublicCatalogTree();
    featuredCategories = tree.categories.slice(0, 8).map((category) => ({
      slug: category.slug,
      name: category.name,
      icon: category.icon ?? "🛠️",
      subcategoryCount: category.subcategories.length,
    }));
  } catch {
    // Keep the page usable if the catalog database is temporarily unavailable.
  }

  return (
    <>
      <PageSeo page={publicPages.home} />
      <HomeClient featuredCategories={featuredCategories} />
    </>
  );
}
