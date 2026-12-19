"use client";

import { useEffect, useState } from "react";
import { StaffPage } from "@/components/layout/StaffPage";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { showToast } from "@/components/ui/Toast";

interface Invoice {
  id: string;
  invoiceNumber: string;
  contractId: string;
  amountVersionId: string;
  specialistId: string;
  specialistUserId: string;
  feePolicyId: string;
  feePolicyVersion: number;
  feeType: string;
  feeValue: number;
  serviceAmountMinor: string;
  visitFeeMinor: string;
  commissionBaseMinor: string;
  amountMinor: string;
  currency: string;
  issuedAt: string;
  dueAt: string;
  status: string;
}

export default function CommissionInvoicesPage() {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/finance/commission-invoices", { headers: authHeaders(), cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message || "دریافت صورتحساب‌ها ناموفق بود");
        setRows(result.data);
      })
      .catch((error) => showToast("error", error instanceof Error ? error.message : "خطا در دریافت اطلاعات"))
      .finally(() => setLoading(false));
  }, []);

  return (
    <StaffPage title="صورتحساب کمیسیون قراردادها" maxWidth="full">
      <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
        <header>
          <h1 className="text-xl font-bold text-text">صورتحساب‌های کمیسیون متخصصان</h1>
          <p className="mt-1 text-sm text-text-muted">سوابق فقط‌خواندنی؛ هر صورتحساب به نسخهٔ نهایی مبلغ و snapshot سیاست زمان قرارداد پیوند دارد.</p>
          <p role="note" className="mt-2 rounded-xl border border-warning/20 bg-warning/5 p-3 text-xs leading-6 text-text-secondary">
            این صفحه مسیر وصول، callback یا تأیید پرداخت صورتحساب را اجرا نمی‌کند. وضعیت ثبت‌شده به‌تنهایی سند مستقل درگاه نیست؛ موارد سررسیدگذشته در تطبیق مالی برای بررسی انسانی گزارش می‌شوند.
          </p>
        </header>
        {loading ? <div className="py-12 text-center text-sm text-text-muted">در حال بارگذاری...</div>
          : rows.length === 0 ? <div className="rounded-2xl border border-border p-8 text-center text-sm text-text-muted">صورتحسابی صادر نشده است.</div>
          : <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full min-w-[900px] text-right text-xs">
              <thead className="bg-surface-muted text-text-muted"><tr>
                <th className="p-3">شناسه</th><th className="p-3">قرارداد</th><th className="p-3">متخصص</th>
                <th className="p-3">مبنای کمیسیون</th><th className="p-3">صورتحساب</th><th className="p-3">سیاست snapshot</th>
                <th className="p-3">صدور / سررسید</th><th className="p-3">وضعیت</th>
              </tr></thead>
              <tbody>{rows.map((row) => <tr key={row.id} className="border-t border-border">
                <td className="p-3 font-mono">{row.invoiceNumber}</td>
                <td className="p-3 font-mono">{row.contractId}</td>
                <td className="p-3 font-mono">{row.specialistId}</td>
                <td className="p-3" dir="ltr">{BigInt(row.commissionBaseMinor).toLocaleString("fa-IR")} {row.currency}</td>
                <td className="p-3 font-bold text-warning" dir="ltr">{BigInt(row.amountMinor).toLocaleString("fa-IR")} {row.currency}</td>
                <td className="p-3">{row.feePolicyId} · v{row.feePolicyVersion} · {row.feeType === "percentage" ? `${row.feeValue}%` : row.feeValue}</td>
                <td className="p-3">{formatJalaliDate(row.issuedAt)}<br />{formatJalaliDate(row.dueAt)}</td>
                <td className="p-3">{row.status}</td>
              </tr>)}</tbody>
            </table>
          </div>}
      </div>
    </StaffPage>
  );
}
