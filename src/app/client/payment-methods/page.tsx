"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, CreditCard, Plus, Trash2, Star, CheckCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { EmptyState } from "@/components/ui/EmptyState";

// ─── KARIXO CUSTOMER PAYMENT METHODS ───────────────────────────────────────
// Saved cards are stored MASKED (only the last 4 digits + a display name are
// kept — the full PAN is never persisted client-side or server-side).

interface SavedCard {
  id: string;
  /** Masked display: **** **** **** 1234 */
  maskedNumber: string;
  holderName: string;
  bankName: string;
  isDefault: boolean;
  addedAt: string;
}

const STORAGE_KEY = "karixo_payment_methods";

function loadCards(): SavedCard[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]") as SavedCard[];
  } catch {
    return [];
  }
}

function saveCards(cards: SavedCard[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
}

function maskNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const last4 = digits.slice(-4);
  return `**** **** **** ${last4}`;
}

function luhnValid(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\s/g, "");
  if (!/^\d{16}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 16; i++) {
    let d = parseInt(digits[15 - i], 10);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export default function ClientPaymentMethodsPage() {
  // Hydration-safe lazy init: loadCards() returns [] on the server; on the
  // client the first render reads localStorage once.
  const [cards, setCards] = useState<SavedCard[]>(() => {
    if (typeof window === "undefined") return [];
    return loadCards();
  });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ number: "", holderName: "", bankName: "" });

  const addCard = () => {
    if (!luhnValid(form.number)) {
      showToast("error", "شماره کارت معتبر نیست");
      return;
    }
    if (!form.holderName.trim()) {
      showToast("error", "نام دارنده کارت الزامی است");
      return;
    }
    const next: SavedCard = {
      id: `card_${Date.now()}`,
      maskedNumber: maskNumber(form.number),
      holderName: form.holderName.trim(),
      bankName: form.bankName.trim() || "بانک",
      isDefault: cards.length === 0,
      addedAt: new Date().toISOString(),
    };
    const updated = [...cards, next];
    saveCards(updated);
    setCards(updated);
    setShowForm(false);
    setForm({ number: "", holderName: "", bankName: "" });
    showToast("success", "کارت با موفقیت افزوده شد");
  };

  const removeCard = (id: string) => {
    const updated = cards.filter((c) => c.id !== id);
    if (updated.length > 0 && !updated.some((c) => c.isDefault)) {
      updated[0].isDefault = true;
    }
    saveCards(updated);
    setCards(updated);
    showToast("info", "کارت حذف شد");
  };

  const setDefault = (id: string) => {
    const updated = cards.map((c) => ({ ...c, isDefault: c.id === id }));
    saveCards(updated);
    setCards(updated);
    showToast("success", "کارت پیش‌فرض تغییر کرد");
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

        {cards.length === 0 && !showForm ? (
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
