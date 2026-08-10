// ─── KARIXO PAYMENT GATEWAY PROVIDER INTERFACE ─────────────────────────────
// Integration seam for real payment gateways. The payment service routes all
// financial operations through a provider; the mock provider preserves the
// current simulated behavior. Future providers: ZarinPal, IDPay, Stripe,
// PayPal, NextPay, …

export interface CreatePaymentInput {
  amount: number;
  requestId: string;
  /** Client/customer reference shown on the gateway. */
  description?: string;
}

export interface CreatePaymentResult {
  success: boolean;
  /** Gateway transaction reference (persisted as gateway_ref). */
  gatewayRef: string;
  /** Where the client is redirected to complete payment. */
  redirectUrl: string;
  message: string;
}

export interface VerifyPaymentInput {
  gatewayRef: string;
  amount: number;
}

export interface VerifyPaymentResult {
  success: boolean;
  message: string;
  /** Confirmed paid amount as reported by the gateway. */
  paidAmount?: number;
}

export interface RefundPaymentInput {
  gatewayRef: string;
  amount: number;
}

export interface RefundPaymentResult {
  success: boolean;
  message: string;
}

export interface PaymentProvider {
  readonly name: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult>;
}

/**
 * Mock provider — simulates a successful gateway. The RESULT of the payment
 * is persisted in PostgreSQL by the payment service; only the gateway
 * interaction itself is simulated.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const gatewayRef = `GW_${Date.now()}`;
    return {
      success: true,
      gatewayRef,
      redirectUrl: `/payment-gateway?txn=${gatewayRef}&amount=${input.amount}`,
      message: "پرداخت ایجاد شد",
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    // Mock: any created reference verifies successfully with the same amount.
    return {
      success: true,
      message: "پرداخت با موفقیت تایید شد",
      paidAmount: input.amount,
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    return {
      success: true,
      message: "بازگشت وجه انجام شد",
    };
  }
}
