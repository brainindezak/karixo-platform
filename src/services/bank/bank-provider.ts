// ─── KARIXO BANK PROVIDER INTERFACE ────────────────────────────────────────
// Integration seam for bank account verification (card + IBAN ownership).
// Today a deterministic mock validates checksums; a real provider (Sheba
// service / card verification gateway) plugs in here without route changes.

import { irIbanValid, luhnValid } from "@/core/utils/bankCard";

export interface BankAccountInput {
  cardNumber: string;
  iban: string;
  bankName: string;
  holderName: string;
}

export interface BankVerificationResult {
  verified: boolean;
  /** Human-readable Persian message for the UI. */
  message: string;
  /** Normalized bank name when resolvable. */
  bankName?: string;
}

export interface BankProvider {
  readonly name: string;
  verifyAccount(input: BankAccountInput): Promise<BankVerificationResult>;
}

/** Common Iranian bank-name aliases (mock lookup table). */
const BANK_ALIASES: Array<{ names: string[]; canonical: string }> = [
  { names: ["ملت", "bank mellat", "mellat", "ملل"], canonical: "بانک ملت" },
  { names: ["ملی", "bank melli", "melli"], canonical: "بانک ملی" },
  { names: ["ملت", "سپه", "bank sepah", "sepah"], canonical: "بانک سپه" },
  { names: ["تجارت", "bank tejarat", "tejarat"], canonical: "بانک تجارت" },
  { names: ["صادرات", "bank saderat", "saderat"], canonical: "بانک صادرات" },
  { names: ["پاسارگاد", "bank pasargad", "pasargad"], canonical: "بانک پاسارگاد" },
  { names: ["پارسیان", "bank parsian", "parsian"], canonical: "بانک پارسیان" },
  { names: ["سامان", "bank saman", "saman"], canonical: "بانک سامان" },
  { names: ["ملل", "بانک ملل", "bank mellal"], canonical: "بانک ملل" },
  { names: ["آینده", "بانک آینده", "bank ayandeh"], canonical: "بانک آینده" },
  { names: ["اقتصاد نوین", "bank eghtesad", "eghtesad"], canonical: "بانک اقتصاد نوین" },
  { names: ["رفاه", "bank refah", "refah"], canonical: "بانک رفاه" },
  { names: ["کشاورزی", "bank keshavarzi", "keshavarzi"], canonical: "بانک کشاورزی" },
  { names: ["مسکن", "bank maskan", "maskan"], canonical: "بانک مسکن" },
  { names: ["دی", "بانک دی", "bank day"], canonical: "بانک دی" },
  { names: ["شهر", "بانک شهر", "bank shahr"], canonical: "بانک شهر" },
];

/**
 * Mock provider — deterministic local validation. A real provider replaces
 * the checksum-only rules with an account-ownership lookup.
 */
export class MockBankProvider implements BankProvider {
  readonly name = "mock";

  async verifyAccount(input: BankAccountInput): Promise<BankVerificationResult> {
    const cardDigits = input.cardNumber.replace(/\D/g, "");
    if (!/^\d{16}$/.test(cardDigits)) {
      return { verified: false, message: "شماره کارت باید ۱۶ رقم باشد" };
    }
    // Checksum-level validation (the same rules the API enforces — defense
    // in depth; a real provider replaces these with account-ownership checks).
    if (!luhnValid(cardDigits)) {
      return { verified: false, message: "شماره کارت معتبر نیست (Luhn)" };
    }
    const iban = input.iban.replace(/\s+/g, "").toUpperCase();
    if (!/^IR\d{24}$/.test(iban)) {
      return { verified: false, message: "شماره شبا معتبر نیست (IR + ۲۴ رقم)" };
    }
    if (!irIbanValid(iban)) {
      return { verified: false, message: "شماره شبا معتبر نیست (رقم کنترل)" };
    }
    const holder = input.holderName.trim();
    if (holder.length < 3) {
      return { verified: false, message: "نام دارنده کارت معتبر نیست" };
    }
    const bank = BANK_ALIASES.find((b) =>
      b.names.some((n) => input.bankName.trim().toLowerCase().includes(n.toLowerCase()))
    );
    return {
      verified: true,
      message: "حساب بانکی با موفقیت تایید شد",
      bankName: bank?.canonical ?? input.bankName.trim(),
    };
  }
}
