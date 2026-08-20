// ─── KARIXO PAYMENT GATEWAY SERVICE ────────────────────────────────────────
// The ONLY entry point for gateway interactions. Financial persistence
// (payments/ledger/escrow/wallet) stays in the payment DB layer; this service
// abstracts WHICH gateway is used.
//
// Hardening provided here:
//   - environment-driven provider selection (PAYMENT_GATEWAY / ZARINPAL / ZIBAL)
//   - timeout handling (AbortController race)
//   - bounded retry for transient create failures
//   - normalized error results (business code never sees gateway exceptions)
//   - callback parsing + signature-verification hook delegation

import type {
  PaymentProvider,
  CreatePaymentInput,
  CreatePaymentResult,
  VerifyPaymentInput,
  VerifyPaymentResult,
  RefundPaymentInput,
  RefundPaymentResult,
  GatewayCallbackPayload,
  CallbackParsedResult,
  PaymentErrorCode,
} from "./payment-provider";
import {
  MockPaymentProvider,
  FailClosedPaymentProvider,
  allowMockPaymentProvider,
} from "./payment-provider";
import { ZarinPalProvider } from "./zarinpal-provider";
import { ZibalProvider } from "./zibal-provider";

const GATEWAY_TIMEOUT_MS = 10000;
const CREATE_RETRIES = 1;

function resolveProvider(): PaymentProvider {
  const configured = (process.env.PAYMENT_GATEWAY || "").toLowerCase();
  const hasZarinpal = Boolean(process.env.ZARINPAL_MERCHANT_ID);
  const hasZibal = Boolean(process.env.ZIBAL_MERCHANT_KEY);

  if (configured === "zarinpal" || hasZarinpal) {
    return new ZarinPalProvider({
      merchantId: process.env.ZARINPAL_MERCHANT_ID || "",
      sandbox: process.env.ZARINPAL_SANDBOX === "true",
    });
  }

  if (configured === "zibal" || hasZibal) {
    return new ZibalProvider({
      merchantKey: process.env.ZIBAL_MERCHANT_KEY || "",
    });
  }

  // Production is fail-closed: mock cannot create a successful payment or
  // settlement. Development/test (or explicit NEXT_PUBLIC_USE_MOCK_API) may
  // use MockPaymentProvider.
  if (configured === "mock" || configured === "") {
    if (!allowMockPaymentProvider()) return new FailClosedPaymentProvider();
    return new MockPaymentProvider();
  }

  return allowMockPaymentProvider() ? new MockPaymentProvider() : new FailClosedPaymentProvider();
}

function toErrorCode(err: unknown): PaymentErrorCode {
  if (err instanceof Error && /timeout|abort/i.test(err.message)) return "provider_timeout";
  return "unknown";
}

class PaymentGatewayService {
  private provider: PaymentProvider | null = null;

  private getProvider(): PaymentProvider {
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  setProviderForTesting(p: PaymentProvider | null) {
    this.provider = p;
  }

  private async withTimeout<T>(fn: () => Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`gateway_timeout after ${GATEWAY_TIMEOUT_MS}ms`)),
        GATEWAY_TIMEOUT_MS
      );
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    let lastError: CreatePaymentResult | null = null;
    for (let attempt = 0; attempt <= CREATE_RETRIES; attempt++) {
      try {
        const result = await this.withTimeout(() => this.getProvider().createPayment(input));
        if (result.success) return result;
        lastError = result;
        if (result.errorCode !== "provider_unavailable") return result;
      } catch (err) {
        lastError = {
          success: false,
          gatewayRef: "",
          redirectUrl: "",
          message: "درگاه پرداخت در دسترس نیست",
          errorCode: toErrorCode(err),
        };
      }
    }
    return (
      lastError ?? {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: "درگاه پرداخت در دسترس نیست",
        errorCode: "provider_unavailable" as PaymentErrorCode,
      }
    );
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    try {
      return await this.withTimeout(() => this.getProvider().verifyPayment(input));
    } catch (err) {
      return {
        success: false,
        message: "تایید پرداخت در درگاه ناموفق بود",
        errorCode: toErrorCode(err),
      };
    }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    try {
      return await this.withTimeout(() => this.getProvider().refundPayment(input));
    } catch (err) {
      return {
        success: false,
        message: "بازگشت وجه ناموفق بود",
        errorCode: toErrorCode(err),
      };
    }
  }

  /** Parses a gateway callback and runs the provider's signature check. */
  async handleCallback(payload: GatewayCallbackPayload): Promise<CallbackParsedResult> {
    const provider = this.getProvider();
    if (!provider.parseCallback) {
      return { gatewayRef: "", success: false, errorCode: "unknown" };
    }
    try {
      return await this.withTimeout(() => provider.parseCallback!(payload));
    } catch (err) {
      return {
        gatewayRef: "",
        success: false,
        errorCode: toErrorCode(err),
      };
    }
  }

  /** Test hook: expose the mock provider for the failure test matrix. */
  get mockProvider(): MockPaymentProvider | null {
    const p = this.getProvider();
    return p instanceof MockPaymentProvider ? (p as MockPaymentProvider) : null;
  }

  get providerName(): string {
    return this.getProvider().name;
  }
}

export const paymentGatewayService = new PaymentGatewayService();
