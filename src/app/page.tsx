import { pageMetadata } from "@/services/seo/metadata";
import { publicPages } from "@/services/seo/publicPages";
import { PageSeo } from "@/components/seo/PageSeo";
import HomeClient from "@/components/landing/HomeClient";
import { CATEGORIES } from "@/db/taxonomy";

export const metadata = pageMetadata({ ...publicPages.home, dynamicImage: true });

export default function HomePage() {
  const featuredCategories = CATEGORIES.slice(0, 8).map((category) => ({
    slug: category.slug,
    name: category.name,
    icon: category.icon,
    subcategoryCount: category.subcategories.length,
  }));

  return (
    <>
      <PageSeo page={publicPages.home} />
      <HomeClient featuredCategories={featuredCategories} />
    </>
  );
}
