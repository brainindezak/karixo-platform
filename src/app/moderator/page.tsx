"use client";

import { useState } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  UserCheck,
  FileCheck,
  Flag,
  MessageSquareWarning,
  Ban,
  AlertTriangle,
  CheckCircle,
  XCircle,
  ChevronLeft,
} from "lucide-react";
import { RolePanelShell, type PanelNavItem } from "@/components/staff/RolePanelShell";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Textarea } from "@/components/ui/Textarea";
import { Modal } from "@/components/ui/Modal";
import { showToast } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";

const navItems: PanelNavItem[] = [
  { href: "/moderator", label: "داشبورد ناظر", icon: <LayoutDashboard size={18} /> },
  { href: "/admin/specialists", label: "بررسی متخصصان", icon: <UserCheck size={18} /> },
  { href: "/admin/users", label: "کاربران", icon: <Flag size={18} /> },
];

const pendingSpecialists = [
  { id: "spc_004", name: "سارا احمدی", skill: "آرایشگری زنانه", docs: 2, at: new Date(Date.now() - 3600000).toISOString() },
  { id: "spc_007", name: "بهرام نوری", skill: "برق ساختمان", docs: 3, at: new Date(Date.now() - 18000000).toISOString() },
  { id: "spc_008", name: "زهرا موسوی", skill: "تدریس زبان", docs: 2, at: new Date(Date.now() - 86400000).toISOString() },
];

const contentReports = [
  { id: "rep_1", type: "نظر", target: "نظر کاربر برای spc_002", reason: "محتوای توهین‌آمیز", severity: "error", at: new Date(Date.now() - 7200000).toISOString() },
  { id: "rep_2", type: "پروفایل", target: "توضیحات متخصص spc_005", reason: "اطلاعات تماس مستقیم", severity: "warning", at: new Date(Date.now() - 43200000).toISOString() },
  { id: "rep_3", type: "درخواست", target: "REQ-3120", reason: "شرح نامرتبط", severity: "warning", at: new Date(Date.now() - 90000000).toISOString() },
];

export default function ModeratorPanel() {
  const [warnTarget, setWarnTarget] = useState<string | null>(null);
  const [warnText, setWarnText] = useState("");
  const [suspendTarget, setSuspendTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const approve = (name: string) => showToast("success", `احراز هویت «${name}» تایید شد`);
  const reject = (name: string) => showToast("warning", `مدارک «${name}» رد شد و به کاربر اطلاع داده شد`);

  const sendWarning = () => {
    if (!warnText.trim()) {
      showToast("error", "متن هشدار را وارد کنید");
      return;
    }
    setBusy(true);
    setTimeout(() => {
      showToast("success", "هشدار ارسال و در گزارش تخلفات ثبت شد");
      setBusy(false);
      setWarnTarget(null);
      setWarnText("");
    }, 700);
  };

  const confirmSuspend = () => {
    setBusy(true);
    setTimeout(() => {
      showToast("success", "تعلیق موقت اعمال شد");
      setBusy(false);
      setSuspendTarget(null);
    }, 700);
  };

  return (
    <RolePanelShell
      roleKey="moderator"
      roleLabel="ناظر"
      title="پنل نظارت"
      subtitle="بررسی متخصصان، تایید مدارک، گزارش تخلفات و مدیریت محتوا"
      navItems={navItems}
      accent="purple"
    >
      {/* Pending verifications */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <FileCheck size={18} className="text-[#a855f7]" />
            متخصصان منتظر تایید
          </h2>
          <Link href="/admin/specialists" className="text-xs text-[#3b82f6] hover:underline flex items-center gap-1">
            همه متخصصان
            <ChevronLeft size={13} />
          </Link>
        </div>

        <div className="space-y-3">
          {pendingSpecialists.map((spc) => (
            <div key={spc.id} className="bg-[#18181b] border border-[#27272a] rounded-3xl p-5 hover:border-[#3f3f46] transition-all">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[#a855f7]/15 text-[#a855f7] flex items-center justify-center font-bold shrink-0">
                    {spc.name[0]}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{spc.name}</span>
                      <Badge variant="warning" size="sm">در انتظار بررسی</Badge>
                    </div>
                    <div className="text-xs text-[#71717a] mt-0.5">
                      {spc.skill} • {spc.docs.toLocaleString("fa-IR")} مدرک • {formatRelativeTime(spc.at)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="success" size="sm" onClick={() => approve(spc.name)}>
                    <CheckCircle size={13} />
                    تایید
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => reject(spc.name)}>
                    <XCircle size={13} />
                    رد
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setWarnTarget(spc.name)}>
                    <AlertTriangle size={13} />
                    هشدار
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Content reports */}
      <section>
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <MessageSquareWarning size={18} className="text-[#ef4444]" />
          گزارش‌های تخلف محتوا
        </h2>

        <div className="bg-[#18181b] border border-[#27272a] rounded-3xl overflow-hidden">
          {contentReports.map((report, i) => (
            <div
              key={report.id}
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 ${
                i < contentReports.length - 1 ? "border-b border-[#27272a]" : ""
              } hover:bg-[#1c1c1f] transition-colors`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="default" size="sm">{report.type}</Badge>
                  <Badge variant={report.severity === "error" ? "danger" : "warning"} size="sm">
                    {report.reason}
                  </Badge>
                </div>
                <div className="text-xs text-[#a1a1aa] mt-1.5">{report.target}</div>
                <div className="text-[10px] text-[#52525b] mt-0.5">{formatRelativeTime(report.at)}</div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button variant="outline" size="sm" onClick={() => showToast("success", "محتوا تایید و گزارش بسته شد")}>
                  تایید محتوا
                </Button>
                <Button variant="danger" size="sm" onClick={() => setSuspendTarget(report.target)}>
                  <Ban size={13} />
                  تعلیق موقت
                </Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Warning modal */}
      <Modal open={!!warnTarget} onClose={() => setWarnTarget(null)} title={`ارسال هشدار به «${warnTarget ?? ""}»`}>
        <div className="space-y-4">
          <Textarea
            label="متن هشدار"
            value={warnText}
            onChange={(e) => setWarnText(e.target.value)}
            rows={4}
            placeholder="دلیل هشدار و اقدام اصلاحی مورد انتظار را بنویسید..."
            required
          />
          <div className="flex gap-2">
            <Button className="flex-1" onClick={sendWarning} loading={busy}>ارسال هشدار</Button>
            <Button variant="secondary" onClick={() => setWarnTarget(null)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!suspendTarget}
        onClose={() => setSuspendTarget(null)}
        onConfirm={confirmSuspend}
        title="تعلیق موقت؟"
        description="محتوا از دسترس عموم خارج و پرونده تخلف برای بررسی بیشتر ثبت می‌شود."
        confirmText="اعمال تعلیق"
        variant="danger"
        loading={busy}
      />
    </RolePanelShell>
  );
}
