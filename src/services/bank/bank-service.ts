// ─── KARIXO BANK SERVICE ───────────────────────────────────────────────────
// The ONLY entry point for bank-account verification. Routes never touch a
// bank provider directly. Environment-driven selection (BANK_PROVIDER),
// mirroring OTP / payment / storage provider seams.

import type { BankProvider, BankAccountInput, BankVerificationResult } from "./bank-provider";
import { MockBankProvider } from "./bank-provider";

const BANK_TIMEOUT_MS = 10000;

function resolveProvider(): BankProvider {
  const configured = process.env.BANK_PROVIDER;
  switch (configured) {
    // case "sheba-gateway": return new ShebaGatewayProvider({ ... });
    default:
      return new MockBankProvider();
  }
}

class BankService {
  private provider: BankProvider | null = null;

  private getProvider(): BankProvider {
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  async verifyAccount(input: BankAccountInput): Promise<BankVerificationResult> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<BankVerificationResult>((resolve) => {
      timer = setTimeout(
        () => resolve({ verified: false, message: "سرویس تایید بانک در دسترس نیست" }),
        BANK_TIMEOUT_MS
      );
    });
    try {
      return await Promise.race([this.getProvider().verifyAccount(input), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

export const bankService = new BankService();
