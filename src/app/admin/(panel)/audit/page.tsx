import { redirect } from "next/navigation";

// Legacy audit-trail view — superseded by `/admin/activity-log`, the
// DB-backed staff audit log (same API, correct response shape, module
// filters and CSV/Excel export). The old page mis-parsed the API response
// (`data` is `{logs, modules}`, not an array) and crashed on render.
// Kept as a redirect so old bookmarks never dead-end.
export default function LegacyAdminAuditRedirect() {
  redirect("/admin/activity-log");
}
