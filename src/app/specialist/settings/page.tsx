import { redirect } from "next/navigation";

// The specialist account settings were merged into the single «پروفایل»
// page (/specialist/profile#settings) — professional profile first, account
// settings layered below it. This route survives only so older links,
// bookmarks and notifications keep landing on the settings section.
export default function SpecialistSettingsPage() {
  redirect("/specialist/profile#settings");
}
