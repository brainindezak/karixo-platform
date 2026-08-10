"use client";

import { useState } from "react";
import Link from "next/link";
import {AlertCircle, ArrowRight, CheckCircle, Eye, ShieldCheck, XCircle} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { EmptyState } from "@/components/ui/EmptyState";

const MOCK_DISPUTES = [
  {
    id: "DSP-001",
    requestId: "REQ-102",
    filedBy: "علی محمدی",
    filedByRole: "client",
    reason: "خدمات ناقص انجام شده",
    status: "under_review",
    createdAt: "۱۴۰۴/۰۲/۱۰",
    amount: 450000,
  },
  {
    id: "DSP-002",
    requestId: "REQ-087",
    filedBy: "مریم حسینی",
    filedByRole: "client",
    reason: "عدم حضور متخصص",
    status: "opened",
    createdAt: "۱۴۰۴/۰۲/۰۹",
    amount: 850000,
  },
  {
    id: "DSP-003",
    requestId: "REQ-095",
    filedBy: "حسین رضایی",
    filedByRole: "specialist",
    reason: "عدم پرداخت توسط مشتری",
    status: "closed",
    createdAt: "۱۴۰۴/۰۱/۲۸",
    amount: 320000,
  },
];

const disputeStatusMap: Record<string, { label: string; variant: "warning" | "danger" | "success" | "info" }> = {
  opened: { label: "باز", variant: "warning" },
  under_review: { label: "در حال بررسی", variant: "info" },
  waiting_evidence: { label: "منتظر مدارک", variant: "warning" },
  decision_made: { label: "تصمیم‌گیری شد", variant: "success" },
  closed: { label: "بسته شد", variant: "success" },
};

export default function AdminDisputesPage() {
  const [activeTab, setActiveTab] = useState("all");

  const filtered = activeTab === "all"
    ? MOCK_DISPUTES
    : MOCK_DISPUTES.filter((d) => d.status === activeTab);

  return (
    <div className="min-h-screen bg-bg">
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-text-faint">|</span>
            <h1 className="font-bold">مدیریت اختلافات</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <Tabs
          tabs={[
            { id: "all", label: "همه", count: MOCK_DISPUTES.length },
            { id: "opened", label: "باز", count: MOCK_DISPUTES.filter((d) => d.status === "opened").length },
            { id: "under_review", label: "در حال بررسی", count: MOCK_DISPUTES.filter((d) => d.status === "under_review").length },
            { id: "closed", label: "بسته شده", count: MOCK_DISPUTES.filter((d) => d.status === "closed").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          {filtered.length === 0 ? (
            <EmptyState icon={<ShieldCheck size={40} />} title="اختلافی یافت نشد" description="هیچ اختلاف فعالی وجود ندارد." />
          ) : (
            <div className="space-y-4">
              {filtered.map((dispute) => {
                const status = disputeStatusMap[dispute.status];
                return (
                  <div
                    key={dispute.id}
                    className="bg-surface border border-border rounded-3xl p-5 hover:border-border-light transition-all"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="font-mono text-xs text-text-muted">{dispute.id}</span>
                          <Badge variant={status.variant}>{status.label}</Badge>
                          <Badge variant={dispute.filedByRole === "client" ? "default" : "info"}>
                            {dispute.filedByRole === "client" ? "مشتری" : "متخصص"}
                          </Badge>
                        </div>
                        <h3 className="font-bold mb-1">{dispute.reason}</h3>
                        <div className="flex items-center gap-4 text-xs text-text-muted">
                          <span>ثبت توسط: {dispute.filedBy}</span>
                          <span>مبلغ: {dispute.amount.toLocaleString("fa-IR")} تومان</span>
                          <span>تاریخ: {dispute.createdAt}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link href={`/admin/disputes/${dispute.id}`}>
                          <Button variant="outline" size="sm">
                            <Eye size={14} />
                            بررسی
                          </Button>
                        </Link>
                      </div>
                    </div>
                    {dispute.status !== "closed" && (
                      <div className="flex gap-2 mt-4 pt-4 border-t border-border">
                        <Button variant="success" size="sm">
                          <CheckCircle size={14} />
                          آزادسازی پرداخت
                        </Button>
                        <Button variant="danger" size="sm">
                          <XCircle size={14} />
                          بازگشت وجه
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Tabs>
      </div>
    </div>
  );
}
