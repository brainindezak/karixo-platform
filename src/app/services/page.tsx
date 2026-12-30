import ServicesDirectory, { type ServicesDirectoryCategory } from "./ServicesDirectory";
import { JsonLd, PageSeo } from "@/components/seo/PageSeo";
import { publicPages } from "@/services/seo/publicPages";
import { getPublicCatalogTree } from "@/services/catalog/publicCatalogCache";
import { itemListLd } from "@/services/seo/jsonLd";
import { siteOrigin } from "@/services/seo/site";

// The root nonce CSP keeps HTML request-rendered. The public catalog projection
// has its own cache; keeping CSP and HTML nonces aligned takes precedence over ISR.

export default async function ServicesPage() {
  const page = publicPages.services;
  let categories: ServicesDirectoryCategory[] = [];
  let totalSpecialtiesCount = 0;
  try {
    const tree = await getPublicCatalogTree();
    totalSpecialtiesCount = tree.categories.reduce(
      (sum, cat) => sum + cat.subcategories.reduce((s, sub) => s + sub.specialties.length, 0),
      0
    );
    categories = tree.categories.map((cat) => ({
      slug: cat.slug,
      name: cat.name,
      icon: cat.icon,
      keywords: cat.keywords,
      subcategories: cat.subcategories.map((sub) => ({
        slug: sub.slug,
        name: sub.name,
        keywords: sub.keywords,
        specialties: sub.specialties.map((sp) => ({
          slug: sp.slug,
          name: sp.name,
          keywords: sp.keywords,
        })),
      })),
    }));
  } catch {
    // Keep the page usable if the catalog database is temporarily unavailable.
  }
  return (
    <>
      <PageSeo page={page} crumbs={[page]} />
      {categories.length > 0 && (
        <JsonLd
          data={itemListLd({
            name: "دسته‌بندی خدمات کاریکسو",
            items: categories.map((c) => ({ name: c.name, url: `${siteOrigin}/services/${c.slug}` })),
          })}
        />
      )}
      <ServicesDirectory categories={categories} totalSpecialtiesCount={totalSpecialtiesCount} />
    </>
  );
}
