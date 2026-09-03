// ─── KARIXO DASHBOARD QUERIES (P6) ─────────────────────────────────────────
// Read-only queries for the client + specialist dashboards: top specialists
// (public explore feed) and the specialist self-summary. No mutations here —
// dashboards just render cache-backed lists.

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { apiQueryFn } from "./apiQuery";

export interface SpecialistSummary {
  id: string;
  name: string | null;
  avatarUrl: string | null;
  isAvailable: boolean;
  verificationStatus: string;
  rating: number;
  totalReviews: number;
  completedJobs: number;
  responseTimeMinutes: number | null;
  trustScore: number;
  newOpportunities: number;
  activeOffers: number;
  activeProjects: number;
  monthlyEarnings: number;
  availableBalance: number;
  profileCompletionScore: number;
}

export function useSpecialistSummaryQuery() {
  return useQuery({
    queryKey: queryKeys.specialistSummary.all,
    queryFn: () => apiQueryFn<SpecialistSummary>("/api/specialists/me/summary"),
  });
}

export interface TopSpecialist {
  id: string;
  name: string;
  rating: number | null;
  completedJobs: number;
  trustScore: number;
  skills: string[];
  bio: string | null;
}

export function useTopSpecialistsQuery() {
  return useQuery({
    queryKey: queryKeys.specialists.explore("rating"),
    queryFn: () =>
      apiQueryFn<{ items?: TopSpecialist[] }>("/api/explore/specialists?sort=rating").then(
        (d) => d.items ?? []
      ),
  });
}
