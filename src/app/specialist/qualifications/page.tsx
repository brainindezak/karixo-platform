import { redirect } from "next/navigation";

/**
 * The standalone «احراز صلاحیت خدمات» page is retired: per-service
 * competency (status, risk level, mandatory license) is now a section of
 * the merged «احراز هویت و صلاحیت خدمت» page. Old links and bookmarks land
 * on that section.
 */
export default function SpecialistQualificationsPage() {
  redirect("/specialist/trust#competency");
}
