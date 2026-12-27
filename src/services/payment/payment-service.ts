// ─── KARIXO PAYMENT GATEWAY SERVICE ────────────────────────────────────────
// Provider selection is explicit per operation. Payment rows persist the exact
// provider used, so a later deployment/configuration change cannot route an
// in-flight payment to a different gateway.
//
// A create timeout is deliberately NOT retried here: the provider may have
// created a transaction even when its response was lost. The caller must retain
// the attempt as uncertain and reconcile it instead of creating a second charge.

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

// Provider contracts are verified PER ADAPTER against the provider's
// official documentation before live routing is enabled for it:
//  - Zibal (verified 2026-12 against help.zibal.ir IPG docs): POST
//    /v1/request {merchant, amount in RIAL, callbackUrl, orderId} →
//    {result:100, trackId}; POST /v1/verify → {result:100|201, status:1,
//    amount in RIAL, refNumber, orderId}; callback is an unsigned GET
//    (success/trackId/orderId/status) that only IDENTIFIES the attempt.
//    Our adapter implements exactly this contract and binds Verify proof
//    to the persisted attempt before any settlement.
//  - Zarinpal: not yet re-verified — stays fail-closed.
// Live routing also requires complete explicit configuration: the public
// sandbox merchant ("zibal"/"sandbox") is never treated as a live key, and
// the callback origin must be a well-formed HTTPS URL. Anything short of
// that fails closed instead of silently charging through a wrong route.
const ZARINPAL_CONTRACT_VERIFIED = false;

function isHttpsOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Complete, explicit Zibal configuration — the ONLY way live Zibal routing opens. */
export function zibalLiveConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const merchant = env.ZIBAL_MERCHANT_KEY?.trim() ?? "";
  const lowered = merchant.toLowerCase();
  if (!merchant || lowered === "zibal" || lowered === "sandbox") return false;
  // The callback must land on a real HTTPS origin we control: either an
  // explicit ZIBAL_CALLBACK_URL or the public site URL fallback.
  return isHttpsOrigin(env.ZIBAL_CALLBACK_URL) || isHttpsOrigin(env.NEXT_PUBLIC_SITE_URL);
}

function resolveProvider(providerName?: string): PaymentProvider {
  const configured = (providerName ?? process.env.PAYMENT_GATEWAY ?? "").toLowerCase();
  const hasZarinpal = Boolean(process.env.ZARINPAL_MERCHANT_ID);
  const hasZibal = Boolean(process.env.ZIBAL_MERCHANT_KEY);

  if (configured === "zarinpal") {
    return ZARINPAL_CONTRACT_VERIFIED && hasZarinpal
      ? new ZarinPalProvider({
          merchantId: process.env.ZARINPAL_MERCHANT_ID!,
          sandbox: process.env.ZARINPAL_SANDBOX === "true",
        })
      : new FailClosedPaymentProvider();
  }

  if (configured === "zibal") {
    return zibalLiveConfigured()
      ? new ZibalProvider({ merchantKey: process.env.ZIBAL_MERCHANT_KEY!.trim() })
      : new FailClosedPaymentProvider();
  }

  if (configured === "mock") {
    return allowMockPaymentProvider() ? new MockPaymentProvider() : new FailClosedPaymentProvider();
  }

  // Do not silently choose a gateway when multiple credentials are present.
  // Explicit PAYMENT_GATEWAY is required in that case.
  if (!configured && hasZarinpal !== hasZibal) {
    // A single credential may route implicitly ONLY when it is the
    // contract-verified live configuration; Zarinpal stays fail-closed.
    if (hasZarinpal) return new FailClosedPaymentProvider();
    return zibalLiveConfigured()
      ? new ZibalProvider({ merchantKey: process.env.ZIBAL_MERCHANT_KEY!.trim() })
      : new FailClosedPaymentProvider();
  }

  if (!configured && !hasZarinpal && !hasZibal && allowMockPaymentProvider()) {
    return new MockPaymentProvider();
  }

  return new FailClosedPaymentProvider();
}

function toErrorCode(err: unknown): PaymentErrorCode {
  if (err instanceof Error && /timeout|abort/i.test(err.message)) return "provider_timeout";
  return "unknown";
}

class PaymentGatewayService {
  private providers = new Map<string, PaymentProvider>();
  private testingProvider: PaymentProvider | null = null;

  private getProvider(providerName?: string): PaymentProvider {
    if (this.testingProvider) return this.testingProvider;
    const key = (providerName ?? process.env.PAYMENT_GATEWAY ?? "").toLowerCase() || "default";
    let provider = this.providers.get(key);
    if (!provider) {
      provider = resolveProvider(providerName);
      this.providers.set(key, provider);
    }
    return provider;
  }

  setProviderForTesting(provider: PaymentProvider | null) {
    this.testingProvider = provider;
    this.providers.clear();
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

  async createPayment(input: CreatePaymentInput, providerName?: string): Promise<CreatePaymentResult> {
    try {
      return await this.withTimeout(() => this.getProvider(providerName).createPayment(input));
    } catch (err) {
      return {
        success: false,
        gatewayRef: "",
        redirectUrl: "",
        message: "نتیجه ایجاد پرداخت نامشخص است؛ پیش از تلاش مجدد وضعیت درگاه باید بررسی شود",
        errorCode: toErrorCode(err),
      };
    }
  }

  async verifyPayment(input: VerifyPaymentInput, providerName?: string): Promise<VerifyPaymentResult> {
    try {
      return await this.withTimeout(() => this.getProvider(providerName).verifyPayment(input));
    } catch (err) {
      return {
        success: false,
        message: "نتیجه استعلام پرداخت نامشخص است؛ امکان تلاش مجدد وجود دارد",
        errorCode: toErrorCode(err),
      };
    }
  }

  /** Live refund outcome and idempotency contracts have not been verified. */
  canSubmitRefund(providerName: string): boolean {
    return providerName === "mock" && allowMockPaymentProvider() && this.getProvider(providerName).name === "mock";
  }

  async refundPayment(input: RefundPaymentInput, providerName?: string): Promise<RefundPaymentResult> {
    try {
      return await this.withTimeout(() => this.getProvider(providerName).refundPayment(input));
    } catch (err) {
      return {
        success: false,
        message: "نتیجه استرداد نامشخص است؛ از ارسال مجدد تا مغایرت‌گیری خودداری کنید",
        errorCode: toErrorCode(err),
      };
    }
  }

  /** Callback fields are untrusted; callers must verify the reference server-side. */
  async handleCallback(payload: GatewayCallbackPayload, providerName?: string): Promise<CallbackParsedResult> {
    const provider = this.getProvider(providerName);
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

  /** Test hook: expose the currently selected mock provider. */
  get mockProvider(): MockPaymentProvider | null {
    const provider = this.getProvider();
    return provider instanceof MockPaymentProvider ? provider : null;
  }

  get providerName(): string {
    return this.getProvider().name;
  }
}

export const paymentGatewayService = new PaymentGatewayService();
