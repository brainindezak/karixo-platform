import { readFileSync } from "node:fs";
import { join } from "node:path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const listRoute = read("src/app/api/admin/users/route.ts");
const detailRoute = read("src/app/api/admin/users/[id]/route.ts");
const auth = read("src/app/api/_lib/authorization.ts");
const checks: Array<[string, boolean]> = [
  ["platform-admin API guard explicitly excludes moderator, support and finance roles", auth.includes('auth.ctx.user.role !== "admin" && auth.ctx.user.role !== "super_admin"')],
  ["user directory read is restricted to platform administrators", listRoute.includes("requirePlatformAdminAccess(req)")],
  ["user detail read and mutation both require platform-admin access", (detailRoute.match(/requirePlatformAdminAccess\(req\)/g) || []).length === 2],
  ["PATCH never relies only on the broad admin.users.view permission", !detailRoute.includes("requireStaffAccess(req, \"admin.users.view\")")],
  ["user-list query does not select every users-table field", !listRoute.includes("user: users") && !listRoute.includes(".select().from(users)")],
  ["user-detail query selects an explicit allowlist of user columns", detailRoute.includes("user: {\n        id: users.id,") && !detailRoute.includes("user: users")],
  ["mutation precondition query selects only fields needed for safe update/audit", detailRoute.includes(".select({ id: users.id, role: users.role, isActive: users.isActive, isVerified: users.isVerified, suspendedAt: users.suspendedAt })")],
  ["admin role is never granted by a non-super_admin actor", (detailRoute.match(/body\.role === "admin" && auth\.ctx\.user\.role !== "super_admin"/g) || []).length === 1],
  ["admin grant check runs before the role mutation is applied", detailRoute.indexOf('body.role === "admin"') > detailRoute.indexOf("ASSIGNABLE_ROLES") && detailRoute.indexOf('body.role === "admin"') < detailRoute.indexOf("patch.role = body.role")],
];
for (const [label, passed] of checks) {
  console.log(`${passed ? "✅" : "❌"} ${label}`);
  if (!passed) process.exitCode = 1;
}
console.log(`Admin user data access: ${checks.filter(([, p]) => p).length}/${checks.length}`);
