// Customer-facing next step for a request status.
// Derived only from the request lifecycle — no client-side money math.
// Workflow-aware (0138): v2_direct contracts never send the customer to a
// Karixo payment gateway — the service fee is settled directly with the
// specialist — while legacy v1_escrow history keeps its payment path.

export interface CustomerRequestNextAction {
  /** True when the customer should act now (not just wait). */
  attention: boolean;
  label: string;
  href: string;
}

export function getCustomerRequestNextAction(
  status: string,
  requestId: string,
  workflowVersion?: string | null
): CustomerRequestNextAction | null {
  const detail = `/client/requests/${requestId}`;
  const isV2 = workflowVersion === "v2_direct";
  switch (status) {
    case "waiting_for_offers":
      return { attention: false, label: "منتظر پیشنهاد متخصصان", href: detail };
    case "offers_received":
      return { attention: true, label: "پیشنهادها را بررسی کنید", href: detail };
    case "specialist_selected":
      return isV2
        ? { attention: true, label: "قرارداد ثبت شد؛ هماهنگی و شروع خدمت", href: detail }
        : { attention: true, label: "ادامه قرارداد و پرداخت", href: detail };
    case "waiting_payment":
      return isV2
        ? { attention: true, label: "هماهنگی و شروع خدمت در فضای پروژه", href: detail }
        : {
            attention: true,
            label: "ادامه پرداخت طبق قرارداد",
            href: `/client/payment?request=${encodeURIComponent(requestId)}`,
          };
    case "payment_confirmed":
    case "contact_unlocked":
      return { attention: false, label: "هماهنگی طبق قرارداد", href: detail };
    case "service_started":
      return { attention: false, label: "خدمت در حال انجام است", href: detail };
    case "service_completed":
      // v2_direct: the specialist's end-of-service declaration is FINAL —
      // there is no customer confirmation step (the label «منتظر تایید شما»
      // must never reach a v2 customer). Legacy v1_escrow still waits for
      // the customer to confirm before settlement.
      return isV2
        ? { attention: false, label: "پروژه تکمیل شد", href: detail }
        : { attention: true, label: "پایان کار را تایید کنید", href: detail };
    case "customer_confirmed":
    case "waiting_settlement":
      return isV2
        ? { attention: false, label: "پروژه نهایی شد", href: detail }
        : { attention: false, label: "تسویه جدا از پرداخت در حال ثبت است", href: detail };
    case "disputed":
      return { attention: true, label: "اختلاف در حال بررسی است", href: `${detail}/dispute` };
    case "settled":
    case "cancelled":
    case "created":
      return null;
    default:
      return null;
  }
}

// Order-list classification lives in core/orders/orderClassification (shared
// with the specialist surfaces); re-exported here for existing consumers.
export {
  classifyCustomerOrder,
  type OrderBucket as CustomerOrderBucket,
} from "@/core/orders/orderClassification";
import { classifyCustomerOrder as classifyOrder } from "@/core/orders/orderClassification";

export function isCustomerRequestOpen(status: string, workflowVersion?: string | null): boolean {
  const bucket = classifyOrder(status, workflowVersion);
  // A disputed order is still open from the customer's side (support is
  // actively handling it), unlike a completed/cancelled one.
  return bucket === "active" || bucket === "disputed";
}
