export type CommissionPolicyCandidate = {
  id: string;
  version: number;
  priority: number;
  specialistId: string | null;
  serviceId: string | null;
  categoryId: string | null;
  isActive: boolean;
  effectiveFrom: Date;
  effectiveUntil: Date | null;
};

export type CommissionPolicyScope = "specialist" | "service" | "category" | "global";

/**
 * Resolve one policy using the commercial precedence, never arbitrary row
 * order: specialist > service > category > global. Within a scope, the most
 * specific active administration decision wins (priority, then version).
 * Date bounds are half-open: effectiveFrom <= asOf < effectiveUntil.
 */
export function resolveCommissionPolicy<T extends CommissionPolicyCandidate>(
  candidates: readonly T[],
  input: { specialistId?: string | null; serviceId?: string | null; categoryId?: string | null; asOf?: Date }
): { policy: T | null; scope: CommissionPolicyScope | null } {
  const asOf = input.asOf ?? new Date();
  const active = candidates.filter((candidate) =>
    candidate.isActive && candidate.effectiveFrom.getTime() <= asOf.getTime() &&
    (candidate.effectiveUntil === null || candidate.effectiveUntil.getTime() > asOf.getTime())
  );
  const scopes: Array<[CommissionPolicyScope, (candidate: T) => boolean]> = [
    ["specialist", (candidate) => Boolean(input.specialistId) && candidate.specialistId === input.specialistId],
    ["service", (candidate) => Boolean(input.serviceId) && candidate.serviceId === input.serviceId],
    ["category", (candidate) => Boolean(input.categoryId) && candidate.categoryId === input.categoryId && candidate.serviceId === null],
    ["global", (candidate) => candidate.specialistId === null && candidate.serviceId === null && candidate.categoryId === null],
  ];
  for (const [scope, matches] of scopes) {
    const matchesInScope = active.filter(matches).sort((a, b) =>
      b.priority - a.priority || b.version - a.version ||
      b.effectiveFrom.getTime() - a.effectiveFrom.getTime() || a.id.localeCompare(b.id)
    );
    if (matchesInScope.length) return { policy: matchesInScope[0], scope };
  }
  return { policy: null, scope: null };
}
