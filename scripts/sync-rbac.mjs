#!/usr/bin/env node
// ─── KARIXO RBAC SYNC (P9) ─────────────────────────────────────────────────
// Makes the DB roles/permissions layer a generated MIRROR of the static TS
// matrix (`src/core/auth/rbac.ts`), which remains the single source of truth
// for runtime enforcement. Idempotent — safe to run on every CI run and on
// deploy (the drift test fails the build when they disagree).
//
// What it does:
//   - Upserts every matrix permission key into `permissions` (module derived
//     from the key prefix). Route-level keys already in the DB are preserved.
//   - Upserts every matrix role into `roles` (guest/client/specialist +
//     the 5 staff roles) marked isSystem.
//   - Replaces the role_permissions links of SYSTEM roles with the matrix
//     lists. Custom (non-system) roles are left untouched — that's the
//     genuinely dynamic layer along with user_roles/systemUsers.
//
// Enforcement is untouched: guards still read the matrix in code; route
// guards still use ROLE_BUILTIN_PERMISSIONS (admin/super_admin wildcard).
// This script only reconciles what the admin UI and audit see.

import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.warn("[sync-rbac] DATABASE_URL is not set — skipping sync (build-only environment).");
  process.exit(0);
}

// ── 1. Read the matrix from the TS source of truth ─────────────────────────
// Uses tsx (already a devDependency, same as src/tests/run-all.ts) so the
// matrix is never duplicated in this script.
const tsxCli = join(root, "node_modules", "tsx", "dist", "cli.mjs");
const probe = spawnSync(
  "node",
  [
    tsxCli,
    "-e",
    `import { rolePermissions } from './src/core/auth/rbac.ts'; console.log(JSON.stringify(rolePermissions));`,
  ],
  { cwd: root, encoding: "utf8" }
);
if (probe.status !== 0) {
  console.error("[sync-rbac] failed to load the matrix from src/core/auth/rbac.ts:");
  console.error(probe.stderr || probe.stdout);
  process.exit(1);
}
const rolePermissions = JSON.parse(probe.stdout.trim().split("\n").pop());
const roles = Object.keys(rolePermissions);
if (roles.length === 0) {
  console.error("[sync-rbac] matrix is empty — refusing to sync.");
  process.exit(1);
}

// ── 2. Connect ─────────────────────────────────────────────────────────────
const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: /localhost|127\.0\.0\.1/.test(databaseUrl) ? undefined : { rejectUnauthorized: false },
});

/** "auth.login" → module "auth"; "admin.users.manage" → module "admin". */
function moduleOf(key) {
  const dot = key.indexOf(".");
  return dot === -1 ? "system" : key.slice(0, dot);
}

/** "auth.login" → "Auth Login" (mirror label only; rbacSeed Persian names are kept). */
function labelOf(key) {
  return key
    .split(".")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).replace(/_/g, " "))
    .join(" ");
}

const ROLE_LABELS = {
  guest: "مهمان",
  client: "مشتری",
  specialist: "متخصص",
  moderator: "ناظر",
  support_agent: "پشتیبان",
  financial_manager: "مدیر مالی",
  admin: "مدیر",
  super_admin: "مدیر ارشد",
};

async function main() {
  await client.connect();
  try {
    await client.query("BEGIN");

    // ── 3. Permissions upsert ─────────────────────────────────────────────
    let insertedPerms = 0;
    const allMatrixPerms = [...new Set(Object.values(rolePermissions).flat())];
    for (const key of allMatrixPerms) {
      const res = await client.query(
        `INSERT INTO permissions (key, name, module, description)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO NOTHING`,
        [key, labelOf(key), moduleOf(key), `Synced from src/core/auth/rbac.ts (P9 mirror)`]
      );
      insertedPerms += res.rowCount || 0;
    }
    console.log(`[sync-rbac] permissions: ${insertedPerms} new, ${allMatrixPerms.length} in matrix`);

    // ── 4. Roles upsert ───────────────────────────────────────────────────
    let insertedRoles = 0;
    const roleIdByKey = new Map();
    for (const role of roles) {
      const res = await client.query(
        `INSERT INTO roles (key, name, description, is_system)
         VALUES ($1, $2, $3, TRUE)
         ON CONFLICT (key) DO NOTHING
         RETURNING id`,
        [role, ROLE_LABELS[role] || role, `System role mirrored from src/core/auth/rbac.ts (P9)`]
      );
      if (res.rowCount && res.rowCount > 0) insertedRoles++;
      const roleRes = await client.query(`SELECT id, is_system FROM roles WHERE key = $1`, [role]);
      roleIdByKey.set(role, roleRes.rows[0]);
    }
    console.log(`[sync-rbac] roles: ${insertedRoles} new, ${roles.length} total in matrix`);

    // ── 5. role_permissions mirror for SYSTEM roles ───────────────────────
    // Fetch all permission ids once.
    const permRows = await client.query(`SELECT id, key FROM permissions`);
    const permIdByKey = new Map(permRows.rows.map((r) => [r.key, r.id]));

    let relinkedRoles = 0;
    for (const role of roles) {
      const dbRole = roleIdByKey.get(role);
      if (!dbRole || !dbRole.is_system) continue; // custom roles are dynamic — never touched

      await client.query(`DELETE FROM role_permissions WHERE role_id = $1`, [dbRole.id]);
      const links = (rolePermissions[role] || [])
        .map((key) => permIdByKey.get(key))
        .filter(Boolean)
        .map((permissionId) => `(${client.escapeLiteral(dbRole.id)}, ${client.escapeLiteral(permissionId)})`);
      if (links.length > 0) {
        await client.query(
          `INSERT INTO role_permissions (role_id, permission_id) VALUES ${links.join(",")}`
        );
      }
      relinkedRoles++;
    }
    console.log(`[sync-rbac] role_permissions: relinked ${relinkedRoles} system roles to the matrix`);

    await client.query("COMMIT");
    console.log("[sync-rbac] done — DB mirror matches src/core/auth/rbac.ts (system roles).");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[sync-rbac] FAILED:", err instanceof Error ? err.message : err);
    process.exit(1);
  } finally {
    await client.end();
  }
}

main();
