"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CreditCard,
  Landmark,
  Plus,
  Trash2,
  Star,
  CheckCircle,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { showToast, ToastContainer } from "@/components/ui/Toast";
import { authHeaders } from "@/components/auth/session";
import { formatJalaliDate } from "@/core/utils/jalali";
import { irIbanValid, luhnValid } from "@/core/utils/bankCard";

// ─── KARIXO SPECIALIST BANK CARDS ──────────────────────────────────────────
// Add / verify / set-default / remove withdrawal cards. The raw PAN is never
// persisted — only a masked form + SHA-256 hash (server-side).

interface BankCard {
  id: string;
  bankName: string;
  cardHolderName: string;
  maskedPan: string;
  iban: string;
  verificationStatus: string;
  isDefault: boolean;
  verifiedAt: string | null;
  createdAt: string;
}

const BANK_PRESETS = [
  "بانک ملت",
  "بانک ملی",
  "بانک تجارت",
  "بانک صادرات",
  "بانک سپه",
  "بانک پاسارگاد",
  "بانک پارسیان",
  "بانک سامان",
  "بانک ملل",
  "بانک آینده",
  "بانک رفاه",
  "بانک کشاورزی",
  "بانک مسکن",
  "بانک دی",
  "بانک شهر",
];

export default function SpecialistBankCardsPage() {
  const [cards, setCards] = useState<BankCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    cardNumber: "",
    bankName: "",
    cardHolderName: "",
    iban: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BankCard | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCards = () => {
    fetch("/api/specialists/me/cards", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCards(d.data || []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadCards();
  }, []);

  const validate = () => {
    const next: Record<string, string> = {};
    if (!luhnValid(form.cardNumber)) next.cardNumber = "شماره کارت معتبر نیست";
    if (!irIbanValid(form.iban)) next.iban = "شماره شبا معتبر نیست (IR + ۲۴ رقم)";
    if (!form.bankName.trim()) next.bankName = "نام بانک الزامی است";
    if (form.cardHolderName.trim().length < 3) next.cardHolderName = "نام دارنده کارت الزامی است";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const addCard = async () => {
    if (!validate()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/specialists/me/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", data.message || "کارت بانکی افزوده و تایید شد");
        setShowForm(false);
        setForm({ cardNumber: "", bankName: "", cardHolderName: "", iban: "" });
        loadCards();
      } else {
        showToast("error", data.message || "خطا در ثبت کارت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const setDefault = async (card: BankCard) => {
    try {
      const res = await fetch(`/api/specialists/me/cards/${card.id}`, {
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

  const deleteCard = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/specialists/me/cards/${deleteTarget.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (res.ok) {
        showToast("success", "کارت حذف شد");
        setDeleteTarget(null);
        loadCards();
      } else {
        showToast("error", data.message || "خطا در حذف کارت");
      }
    } catch {
      showToast("error", "خطا در ارتباط با سرور");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg">
      <ToastContainer />

      <header className="bg-bg/80 backdrop-blur-xl border-b border-surface sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/specialist/earnings" className="flex items-center gap-2 text-sm text-text-secondary hover:text-text">
            <ArrowRight size={18} />
            بازگشت
          </Link>
          <h1 className="font-bold text-sm">کارت‌های بانکی</h1>
          <div className="w-16" />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Info */}
        <div className="bg-accent/10 border border-accent/20 rounded-2xl p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck size={18} className="text-accent shrink-0 mt-0.5" />
            <div className="text-sm text-text-secondary">
              <p className="font-medium text-text mb-1">برداشت امن وجه</p>
              <p>
                کارت شما پس از ثبت، با الگوریتم‌های اعتبارسنجی (Luhn و شبا) بررسی و در صورت تایید
                برای برداشت فعال می‌شود. شماره کارت به صورت کامل ذخیره نمی‌شود.
              </p>
            </div>
          </div>
        </div>

        {/* Cards */}
        {loading ? (
          <div className="text-text-secondary text-sm">در حال بارگذاری...</div>
        ) : cards.length === 0 ? (
          <EmptyState
            icon={<CreditCard size={40} />}
            title="کارت بانکی ثبت نشده"
            description="برای دریافت وجه پروژه‌ها، یک کارت بانکی اضافه کنید"
            action={
              <Button onClick={() => setShowForm(true)}>
                <Plus size={16} />
                افزودن کارت
              </Button>
            }
          />
        ) : (
          <div className="space-y-4">
            {cards.map((card) => (
              <div key={card.id} className="bg-surface border border-border rounded-3xl p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent">
                      <Landmark size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="font-bold text-sm">{card.bankName}</h3>
                        {card.isDefault && (
                          <Badge variant="info" size="sm">
                            <Star size={10} className="ml-1" />
                            پیش‌فرض
                          </Badge>
                        )}
                        {card.verificationStatus === "approved" ? (
                          <Badge variant="success" size="sm">
                            <CheckCircle size={10} className="ml-1" />
                            تایید شده
                          </Badge>
                        ) : (
                          <Badge variant="danger" size="sm">
                            <XCircle size={10} className="ml-1" />
                            تایید نشده
                          </Badge>
                        )}
                      </div>
                      <div className="text-sm font-mono" dir="ltr">{card.maskedPan}</div>
                      <div className="text-xs text-text-muted mt-0.5">{card.cardHolderName}</div>
                      <div className="text-xs text-text-muted font-mono mt-0.5" dir="ltr">{card.iban}</div>
                      <div className="text-[10px] text-text-faint mt-1">
                        ثبت در {formatJalaliDate(card.createdAt)}
                        {card.verifiedAt && ` • تایید در ${formatJalaliDate(card.verifiedAt)}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    {!card.isDefault && (
                      <Button variant="outline" size="sm" onClick={() => setDefault(card)}>
                        <Star size={14} />
                        پیش‌فرض کن
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDeleteTarget(card)}>
                      <Trash2 size={14} />
                      حذف
                    </Button>
                  </div>
                </div>
              </div>
            ))}
            <Button variant="outline" className="w-full" onClick={() => setShowForm(true)}>
              <Plus size={16} />
              افزودن کارت جدید
            </Button>
          </div>
        )}
      </div>

      {/* Add card modal */}
      <Modal open={showForm} onClose={() => setShowForm(false)} title="افزودن کارت بانکی" size="md">
        <div className="space-y-4">
          <Input
            label="شماره کارت"
            placeholder="6219 8619 1234 5678"
            value={form.cardNumber}
            onChange={(e) => setForm({ ...form, cardNumber: e.target.value })}
            dir="ltr"
            error={errors.cardNumber}
          />
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-1.5">نام بانک</label>
            <select
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full bg-bg border border-border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent text-text-secondary"
            >
              <option value="">انتخاب بانک...</option>
              {BANK_PRESETS.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            {errors.bankName && <p className="text-xs text-danger mt-1">{errors.bankName}</p>}
          </div>
          <Input
            label="نام دارنده کارت"
            placeholder="حسین رضایی"
            value={form.cardHolderName}
            onChange={(e) => setForm({ ...form, cardHolderName: e.target.value })}
            error={errors.cardHolderName}
          />
          <Input
            label="شماره شبا (IBAN)"
            placeholder="IR062960000000100324200001"
            value={form.iban}
            onChange={(e) => setForm({ ...form, iban: e.target.value })}
            dir="ltr"
            error={errors.iban}
          />
          <div className="flex gap-2 pt-2">
            <Button className="flex-1" loading={submitting} onClick={addCard}>
              <ShieldCheck size={14} />
              ثبت و بررسی کارت
            </Button>
            <Button variant="outline" onClick={() => setShowForm(false)}>انصراف</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteCard}
        loading={deleting}
        title="حذف کارت بانکی"
        description={
          deleteTarget
            ? `کارت ${deleteTarget.bankName} (${deleteTarget.maskedPan}) حذف شود؟`
            : ""
        }
        confirmText="حذف کارت"
        variant="danger"
      />
    </div>
  );
}
