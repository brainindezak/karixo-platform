"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { ArrowRight, CreditCard, Plus, Trash2, Star, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";
import { authHeaders } from "@/components/auth/session";
import { luhnValid } from "@/core/utils/bankCard";

// ─── KARIXO CUSTOMER PAYMENT METHODS (M14.1) ───────────────────────────────
// Database-backed saved cards (payment_methods table). Only the masked PAN
// (+ SHA-256 hash) is stored server-side — the full PAN is never persisted.

interface SavedCard {
  id: string;
  /** Masked display: **** **** **** 1234 */
  maskedNumber: string;
  holderName: string;
  bankName: string;
  isDefault: boolean;
  addedAt: string;
}

export default function ClientPaymentMethodsPage() {
  const [cards, setCards] = useState<SavedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ number: "", holderName: "", bankName: "" });

  const loadCards = () => {
    fetch("/api/users/payment-methods", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setCards(
            (d.data || []).map((c: { id: string; maskedPan: string; cardHolderName: string; bankName: string; isDefault: boolean; createdAt: string }) => ({
              id: c.id,
              maskedNumber: c.maskedPan,
              holderName: c.cardHolderName,
              bankName: c.bankName,
              isDefault: c.isDefault,
              addedAt: c.createdAt,
            }))
          );
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCards();
  }, []);

  const addCard = async () => {
    if (!luhnValid(form.number)) {
      showToast("error", "شماره کارت معتبر نیست");
      return;
    }
    if (!form.holderName.trim()) {
      showToast("error", "نام دارنده کارت الزامی است");
      return;
    }
    try {
      const res = await fetch("/api/users/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          cardNumber: form.number,
          holderName: form.holderName.trim(),
          bankName: form.bankName.trim() || "بانک",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "کارت با موفقیت افزوده شد");
        setShowForm(false);
        setForm({ number: "", holderName: "", bankName: "" });
        loadCards();
      } else {
        showToast("error", data.message || "خطا در افزودن کارت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  const removeCard = async (id: string) => {
    try {
      const res = await fetch(`/api/users/payment-methods/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("info", "کارت حذف شد");
        loadCards();
      } else {
        showToast("error", data.message || "خطا در حذف کارت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  const setDefault = async (id: string) => {
    try {
      const res = await fetch(`/api/users/payment-methods/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ isDefault: true }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "کارت پیش‌فرض تغییر کرد");
        loadCards();
      } else {
        showToast("error", data.message || "خطا در تغییر کارت پیش‌فرض");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />
      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/client/dashboard" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} aria-hidden="true" />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">روش‌های پرداخت</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4 text-xs text-text-secondary leading-relaxed">
          <CreditCard size={14} className="inline ml-1 text-accent" aria-hidden="true" />
          شماره کامل کارت هرگز ذخیره نمی‌شود — فقط ۴ رقم آخر برای شناسایی نگهداری می‌شود.
        </div>

        {loading ? (
          <div className="text-sm text-text-muted py-8 text-center">در حال بارگذاری...</div>
        ) : cards.length === 0 && !showForm ? (
          <div className="bg-surface border border-border rounded-3xl">
            <EmptyState
              icon={<CreditCard size={40} />}
              title="کارتی ذخیره نشده است"
              description="برای پرداخت سریع‌تر، کارت خود را اضافه کنید"
              action={
                <Button onClick={() => setShowForm(true)}>
                  <Plus size={16} aria-hidden="true" />
                  افزودن کارت
                </Button>
              }
            />
          </div>
        ) : (
          <div className="space-y-3">
            {cards.map((card) => (
              <div key={card.id} className="bg-surface border border-border rounded-2xl p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-accent/10 flex items-center justify-center text-accent shrink-0">
                    <CreditCard size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-medium text-sm flex items-center gap-2">
                      {card.maskedNumber}
                      {card.isDefault && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-success">
                          <CheckCircle size={11} aria-hidden="true" /> پیش‌فرض
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-text-muted truncate">{card.holderName} • {card.bankName}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!card.isDefault && (
                    <Button variant="ghost" size="sm" onClick={() => setDefault(card.id)}>
                      <Star size={14} aria-hidden="true" />
                      پیش‌فرض
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" onClick={() => removeCard(card.id)} className="text-danger hover:text-danger">
                    <Trash2 size={14} aria-hidden="true" />
                    حذف
                  </Button>
                </div>
              </div>
            ))}
            {!showForm && (
              <Button variant="outline" className="w-full" onClick={() => setShowForm(true)}>
                <Plus size={16} aria-hidden="true" />
                افزودن کارت جدید
              </Button>
            )}
          </div>
        )}

        {showForm && (
          <div className="bg-surface border border-border rounded-3xl p-6 space-y-4">
            <h2 className="font-bold">افزودن کارت جدید</h2>
            <Input
              label="شماره کارت"
              value={form.number}
              onChange={(e) => setForm({ ...form, number: e.target.value })}
              placeholder="1234 5678 9012 3456"
              dir="ltr"
              maxLength={19}
            />
            <Input
              label="نام دارنده کارت"
              value={form.holderName}
              onChange={(e) => setForm({ ...form, holderName: e.target.value })}
              placeholder="علی محمدی"
            />
            <Input
              label="نام بانک"
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              placeholder="بانک ملت"
            />
            <div className="flex gap-2">
              <Button onClick={addCard} className="flex-1">افزودن کارت</Button>
              <Button variant="secondary" onClick={() => setShowForm(false)}>انصراف</Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
