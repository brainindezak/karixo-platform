import { redirect } from "next/navigation";

/**
 * The standalone «احراز هویت (اختیاری)» page is retired: identity now lives
 * on the merged «احراز هویت و صلاحیت خدمت» page (the trust center), as the
 * step right after choosing the service and delivery method. Old links and
 * bookmarks land on the identity section of the merged page.
 */
export default function VerificationPage() {
  redirect("/specialist/trust#identity");
}
