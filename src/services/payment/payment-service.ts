// ─── KARIXO PAYMENT GATEWAY SERVICE ────────────────────────────────────────
// The ONLY entry point for gateway interactions. Financial persistence
// (payments/ledger/escrow/wallet) stays in the payment DB layer; this service
// abstracts WHICH gateway is used.

import type {
  PaymentProvider,
  CreatePaymentInput,
  CreatePaymentResult,
  VerifyPaymentInput,
  VerifyPaymentResult,
  RefundPaymentInput,
  RefundPaymentResult,
} from "./payment-provider";
import { MockPaymentProvider } from "./payment-provider";

function resolveProvider(): PaymentProvider {
  const configured = process.env.PAYMENT_GATEWAY;
  // Future: "zarinpal" | "idpay" | "stripe" | "paypal" → construct provider
  // with merchant credentials from env.
  void configured;
  return new MockPaymentProvider();
}

class PaymentGatewayService {
  private provider: PaymentProvider | null = null;

  private getProvider(): PaymentProvider {
    if (!this.provider) this.provider = resolveProvider();
    return this.provider;
  }

  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return this.getProvider().createPayment(input);
  }

  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    return this.getProvider().verifyPayment(input);
  }

  refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    return this.getProvider().refundPayment(input);
  }
}

export const paymentGatewayService = new PaymentGatewayService();
