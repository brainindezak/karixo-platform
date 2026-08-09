"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Search, CheckCircle, XCircle, Eye, Star } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Tabs } from "@/components/ui/Tabs";
import { showToast, ToastContainer } from "@/components/ui/Toast";

const MOCK_SPECIALISTS = [
  { id: "spc_001", name: "حسین رضایی", phone: "09123456780", skills: ["تعمیر کولر", "لوله‌کشی"], rating: 4.7, jobs: 230, verificationStatus: "approved", registeredAt: "1404/01/10" },
  { id: "spc_002", name: "مهدی کریمی", phone: "09121234567", skills: ["نظافت منزل", "قالیشویی"], rating: 4.9, jobs: 560, verificationStatus: "approved", registeredAt: "1403/11/05" },
  { id: "spc_003", name: "رضا احمدی", phone: "09131234567", skills: ["تعمیر موبایل"], rating: 4.5, jobs: 142, verificationStatus: "approved", registeredAt: "1404/02/01" },
  { id: "spc_004", name: "سارا احمدی", phone: "09367890123", skills: ["آرایشگری زنانه"], rating: 0, jobs: 0, verificationStatus: "pending", registeredAt: "1404/02/05" },
  { id: "spc_005", name: "علیرضا نوری", phone: "09189876543", skills: ["نقاشی ساختمان"], rating: 4.2, jobs: 45, verificationStatus: "rejected", registeredAt: "1404/01/25" },
];

const statusMap: Record<string, { label: string; variant: "success" | "warning" | "danger" }> = {
  approved: { label: "تایید شده", variant: "success" },
  pending: { label: "در حال بررسی", variant: "warning" },
  rejected: { label: "رد شده", variant: "danger" },
};

export default function AdminSpecialistsPage() {
  const [activeTab, setActiveTab] = useState("all");
  const [search, setSearch] = useState("");

  let filtered = MOCK_SPECIALISTS;
  if (activeTab !== "all") filtered = filtered.filter((s) => s.verificationStatus === activeTab);
  if (search) filtered = filtered.filter((s) => s.name.includes(search) || s.phone.includes(search));

  const approve = (id: string, name: string) => {
    showToast("success", `${name} تایید شد`);
  };
  const reject = (id: string, name: string) => {
    showToast("warning", `${name} رد شد`);
  };

  return (
    <div className="min-h-screen bg-[#09090b]">
      <ToastContainer />

      <header className="bg-[#09090b]/80 backdrop-blur-xl border-b border-[#18181b] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/admin/dashboard" className="flex items-center gap-2 text-sm text-[#a1a1aa] hover:text-[#fafafa]">
              <ArrowRight size={18} />
              بازگشت
            </Link>
            <span className="text-[#52525b]">|</span>
            <h1 className="font-bold">مدیریت متخصصین</h1>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1 max-w-md">
            <Input
              placeholder="جستجوی متخصص..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={<Search size={18} />}
            />
          </div>
        </div>

        <Tabs
          tabs={[
            { id: "all", label: "همه", count: MOCK_SPECIALISTS.length },
            { id: "pending", label: "در انتظار بررسی", count: MOCK_SPECIALISTS.filter(s => s.verificationStatus === "pending").length },
            { id: "approved", label: "تایید شده", count: MOCK_SPECIALISTS.filter(s => s.verificationStatus === "approved").length },
            { id: "rejected", label: "رد شده", count: MOCK_SPECIALISTS.filter(s => s.verificationStatus === "rejected").length },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        >
          <div className="space-y-3">
            {filtered.map((spc) => {
              const status = statusMap[spc.verificationStatus];
              return (
                <div key={spc.id} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 flex-1">
                      <div className="w-12 h-12 rounded-full bg-[#3b82f6]/20 flex items-center justify-center text-[#3b82f6] font-bold">
                        {spc.name[0]}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <h3 className="font-bold text-sm">{spc.name}</h3>
                          <Badge variant={status.variant} size="sm">{status.label}</Badge>
                        </div>
                        <p className="text-xs text-[#71717a] mb-2">📱 {spc.phone} • ثبت‌نام: {spc.registeredAt}</p>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {spc.skills.map((skill) => (
                            <Badge key={skill} variant="default" size="sm">{skill}</Badge>
                          ))}
                        </div>
                        {spc.jobs > 0 && (
                          <div className="flex items-center gap-3 text-xs text-[#71717a]">
                            <span className="flex items-center gap-1">
                              <Star size={12} className="fill-[#f59e0b] text-[#f59e0b]" />
                              {spc.rating.toFixed(1)}
                            </span>
                            <span>{spc.jobs.toLocaleString("fa-IR")} کار موفق</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="outline" size="sm">
                        <Eye size={14} />
                        بررسی مدارک
                      </Button>
                      {spc.verificationStatus === "pending" && (
                        <>
                          <Button variant="success" size="sm" onClick={() => approve(spc.id, spc.name)}>
                            <CheckCircle size={14} />
                            تایید
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => reject(spc.id, spc.name)}>
                            <XCircle size={14} />
                            رد
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Tabs>
      </div>
    </div>
  );
}
