"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AppPage } from "@/components/layout/AppPage";
import { RequestCard } from "@/components/marketplace/RequestCard";
import { authHeaders } from "@/components/auth/session";
import { playClickTick } from "@/core/sound/soundEngine";
import { classifyCustomerOrder } from "@/core/orders/orderClassification";

interface Request {
  id: string;
  title: string;
  description: string;
  status: string;
  workflowVersion?: string | null;
  offerCount: number;
  isUrgent: boolean;
  budgetMin: number;
  budgetMax: number;
  createdAt: string;
}

// Order buckets (core/orders/orderClassification): the two contract
// generations END differently — v2_direct orders finish at the specialist's
// service_completed declaration, legacy v1_escrow at settled. Completed and
// cancelled orders are history under their own tabs; the ACTIVE list holds
// only genuinely in-flight orders (a disputed order stays active while
// support handles it). History is never deleted.

export default function ClientRequestsPage() {
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("active");

  useEffect(() => {
    fetch("/api/requests", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setRequests(d.data.requests);
      })
      .finally(() => setLoading(false));
  }, []);

  const bucketOf = (r: Request) => classifyCustomerOrder(r.status, r.workflowVersion);
  const countOf = (tab: string) => requests.filter((r) => {
    if (tab === "all") return true;
    if (tab === "active") {
      const b = bucketOf(r);
      return b === "active" || b === "disputed";
    }
    return bucketOf(r) === tab;
  }).length;

  const filtered = requests.filter((r) => {
    if (activeTab === "active") {
      const b = bucketOf(r);
      if (b !== "active" && b !== "disputed") return false;
    } else if (activeTab !== "all" && bucketOf(r) !== activeTab) return false;
    if (search && !r.title.includes(search) && !r.description.includes(search)) return false;
    return true;
  });

  return (
    <AppPage maxWidth="5xl">
      <div className="space-y-6">
        <PageHeader
          backHref="/client/dashboard"
          backLabel="بازگشت به میز کار"
          title="مدیریت درخواست‌ها و سفارش‌های من"
          actions={
            <Link href="/client/create-request" onClick={playClickTick}>
              <Button size="sm" className="cta-shine">
                <Plus size={14} />
                سفارش جدید
              </Button>
            </Link>
          }
        />

        <Input
          placeholder="جستجو در عناوین و شرح سفارش‌ها..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          icon={<Search size={16} />}
        />

        <Tabs
          tabs={[
            { id: "active", label: `فعال (${countOf("active").toLocaleString("fa-IR")})` },
            { id: "completed", label: `تکمیل‌شده (${countOf("completed").toLocaleString("fa-IR")})` },
            { id: "cancelled", label: `لغوشده (${countOf("cancelled").toLocaleString("fa-IR")})` },
            { id: "all", label: "همه (تاریخچه)" },
          ]}
          activeTab={activeTab}
          onChange={(tab) => {
            playClickTick();
            setActiveTab(tab);
          }}
        >
          {loading ? (
            <div className="space-y-3 pt-1">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="surface-card">
              <EmptyState
                icon={<ClipboardList size={32} />}
                title="سفارشی در این وضعیت یافت نشد"
                description="فیلترها را تغییر دهید یا سفارش جدیدی ثبت کنید."
                action={
                  <Link href="/client/create-request">
                    <Button size="sm">ثبت سفارش جدید</Button>
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((req) => (
                <RequestCard
                  key={req.id}
                  href={`/client/requests/${req.id}`}
                  title={req.title}
                  description={req.description}
                  status={req.status}
                  workflowVersion={req.workflowVersion}
                  isUrgent={req.isUrgent}
                  offerCount={req.offerCount}
                  createdAt={req.createdAt}
                  budgetMin={req.budgetMin}
                  budgetMax={req.budgetMax}
                  onClick={playClickTick}
                />
              ))}
            </div>
          )}
        </Tabs>
      </div>
    </AppPage>
  );
}
