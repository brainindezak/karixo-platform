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
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { formatRelativeTime } from "@/core/utils/jalali";
import { playClickTick, playSuccessChime } from "@/core/sound/soundEngine";

const navItems: PanelNavItem[] = [
  { href: "/moderator", label: "میز کار ناظر", icon: <LayoutDashboard size={18} /> },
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

  const approve = (name: string) => {
    playClickTick();
    playSuccessChime();
    showToast("success", `احراز هویت «${name}» تایید شد`);
  };

  const reject = (name: string) => {
    playClickTick();
    showToast("warning", `مدارک «${name}» رد شد و به کاربر اطلاع داده شد`);
  };

  const sendWarning = () => {
    if (!warnText.trim()) {
      showToast("error", "متن هشدار را وارد کنید");
      return;
    }
    setBusy(true);
    playClickTick();
    setTimeout(() => {
      playSuccessChime();
      showToast("success", "هشدار ارسال و در پرونده نظارتی ثبت شد");
      setBusy(false);
      setWarnTarget(null);
      setWarnText("");
    }, 600);
  };

  const confirmSuspend = () => {
    setBusy(true);
    playClickTick();
    setTimeout(() => {
      showToast("success", "تعلیق موقت با موفقیت اعمال شد");
      setBusy(false);
      setSuspendTarget(null);
    }, 600);
  };

  return (
    <RolePanelShell
      roleKey="moderator"
      roleLabel="ناظر محتوا"
      title="پنل نظارت و پایش محتوا"
      subtitle="بررسی متخصصان، تایید مدارک و گزارش‌های تخلف"
      navItems={navItems}
      accent="purple"
    >
      <ToastContainer />
      <div className="space-y-6 font-sans">
        {/* Pending verifications */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold flex items-center gap-2 text-white">
              <FileCheck size={18} className="text-purple-400" />
              متخصصان منتظر تایید مدارک
            </h2>
            <Link href="/admin/specialists" className="text-xs text-blue-400 hover:underline flex items-center gap-1">
              همه متخصصان
              <ChevronLeft size={13} />
            </Link>
          </div>

          <div className="space-y-3">
            {pendingSpecialists.map((spc) => (
              <div key={spc.id} className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl p-5 hover:border-purple-500/40 transition-all card-lift">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-purple-500/15 border border-purple-500/25 text-purple-400 flex items-center justify-center font-bold text-sm shrink-0">
                      {spc.name[0]}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="font-bold text-sm text-white">{spc.name}</span>
                        <Badge variant="warning" size="sm">در انتظار بررسی</Badge>
                      </div>
                      <div className="text-xs text-zinc-400">
                        {spc.skill} • {spc.docs.toLocaleString("fa-IR")} مدرک • {formatRelativeTime(spc.at)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <Button variant="success" size="sm" className="text-xs font-bold rounded-xl" onClick={() => approve(spc.name)}>
                      <CheckCircle size={13} className="ml-1" />
                      تایید
                    </Button>
                    <Button variant="danger" size="sm" className="text-xs font-bold rounded-xl" onClick={() => reject(spc.name)}>
                      <XCircle size={13} className="ml-1" />
                      رد
                    </Button>
                    <Button variant="outline" size="sm" className="text-xs border-zinc-800 rounded-xl" onClick={() => setWarnTarget(spc.name)}>
                      <AlertTriangle size={13} className="ml-1" />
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
          <h2 className="text-base font-bold mb-4 flex items-center gap-2 text-white">
            <MessageSquareWarning size={18} className="text-red-400" />
            گزارش‌های تخلف و محتوای مشکوک
          </h2>

          <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-3xl overflow-hidden shadow-xl">
            {contentReports.map((report, i) => (
              <div
                key={report.id}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 ${
                  i < contentReports.length - 1 ? "border-b border-zinc-800/60" : ""
                } hover:bg-zinc-900/80 transition-colors`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <Badge variant="default" size="sm">{report.type}</Badge>
                    <Badge variant={report.severity === "error" ? "danger" : "warning"} size="sm">
                      {report.reason}
                    </Badge>
                  </div>
                  <div className="text-xs text-zinc-300 mt-1">{report.target}</div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">{formatRelativeTime(report.at)}</div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="outline" size="sm" className="text-xs border-zinc-800" onClick={() => showToast("success", "محتوا بررسی و تایید شد")}>
                    تایید محتوا
                  </Button>
                  <Button variant="danger" size="sm" className="text-xs font-bold" onClick={() => setSuspendTarget(report.target)}>
                    <Ban size={13} className="ml-1" />
                    تعلیق موقت
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Warning modal */}
        <Modal open={Boolean(warnTarget)} onClose={() => setWarnTarget(null)} title={`ارسال اخطار رسمی به «${warnTarget ?? ""}»`}>
          <div className="space-y-4 py-2 text-xs">
            <Textarea
              label="متن اخطار و اقدام اصلاحی"
              value={warnText}
              onChange={(e) => setWarnText(e.target.value)}
              rows={4}
              placeholder="دلیل اخطار و مهلت اصلاح را بنویسید..."
              required
              className="bg-zinc-950"
            />
            <div className="flex gap-2 pt-2">
              <Button className="flex-1 bg-amber-600 hover:bg-amber-500 text-xs font-bold rounded-xl" onClick={sendWarning} loading={busy}>ارسال اخطار</Button>
              <Button variant="outline" className="border-zinc-800 text-xs rounded-xl" onClick={() => setWarnTarget(null)}>انصراف</Button>
            </div>
          </div>
        </Modal>

        <ConfirmDialog
          open={Boolean(suspendTarget)}
          onClose={() => setSuspendTarget(null)}
          onConfirm={confirmSuspend}
          title="اعمال تعلیق موقت؟"
          description="محتوا از دسترس عموم خارج شده و حساب کاربری موقتاً مسدود می‌شود."
          confirmText="اعمال تعلیق"
          variant="danger"
          loading={busy}
        />
      </div>
    </RolePanelShell>
  );
}
