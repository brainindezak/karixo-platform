"use client";

// ─── KARIXO STAFF SESSION HOOK ────────────────────────────────────────────
// Resolves the current staff member's role AND their live permission set,
// loaded from the RBAC database (never hardcoded in components).

import { useEffect, useState } from "react";
import { useCurrentUser } from "./useCurrentUser";
import type { Role } from "@/core/auth/rbac";

interface RoleRecord {
  id: string;
  key: string;
  name: string;
  permissionKeys: string[];
}

export interface StaffSession {
  role: Role | null;
  roleName: string;
  permissions: string[];
  isAuthenticated: boolean;
  isLoading: boolean;
  /** Checks a single permission key against the live RBAC set. */
  can: (permissionKey: string) => boolean;
  /** True when at least one of the keys is granted. */
  canAny: (permissionKeys: string[]) => boolean;
}

export function useStaffSession(): StaffSession {
  const { user, isAuthenticated, isLoading: sessionLoading } = useCurrentUser();
  const [permissions, setPermissions] = useState<string[]>([]);
  const [roleName, setRoleName] = useState("");
  const [permLoading, setPermLoading] = useState(true);

  useEffect(() => {
    if (sessionLoading) return;
    if (!isAuthenticated || !user) {
      setPermissions([]);
      setPermLoading(false);
      return;
    }

    let active = true;
    fetch("/api/admin/roles")
      .then((r) => r.json())
      .then((d) => {
        if (!active || !d?.success) return;
        const match = (d.data as RoleRecord[]).find((r) => r.key === user.role);
        setPermissions(match?.permissionKeys ?? []);
        setRoleName(match?.name ?? "");
      })
      .catch(() => undefined)
      .finally(() => active && setPermLoading(false));

    return () => {
      active = false;
    };
  }, [sessionLoading, isAuthenticated, user]);

  const can = (key: string) => permissions.includes(key);
  const canAny = (keys: string[]) => keys.some((k) => permissions.includes(k));

  return {
    role: user?.role ?? null,
    roleName,
    permissions,
    isAuthenticated,
    isLoading: sessionLoading || permLoading,
    can,
    canAny,
  };
}
