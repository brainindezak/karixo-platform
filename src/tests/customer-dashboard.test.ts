// Customer dashboard next-action helper — no DB, no browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  getCustomerRequestNextAction,
  isCustomerRequestOpen,
} from "@/core/client/customerRequestNextAction";
import {
  classifyBookingOrder,
  classifyCustomerOrder,
  classifySpecialistRequestOrder,
} from "@/core/orders/orderClassification";
import { getRequestStatusMeta } from "@/components/ui/StatusBadge";

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, extra?: unknown) {
  if (ok) {
    passed++;
    console.log(`✅ ${name}`);
  } else {
    failed++;
    console.log(`❌ ${name}`, extra ?? "");
  }
}

const dashboard = readFileSync(join(process.cwd(), "src/app/client/dashboard/page.tsx"), "utf8");

console.log("\n🧭 Customer dashboard journey");
console.log("==================================================");

check(
  "offers_received is an attention step to request detail",
  getCustomerRequestNextAction("offers_received", "req_1")?.attention === true &&
    getCustomerRequestNextAction("offers_received", "req_1")?.href === "/client/requests/req_1"
);

check(
  "waiting_payment points to payment page for that request",
  getCustomerRequestNextAction("waiting_payment", "req_9")?.href === "/client/payment?request=req_9"
);

check(
  "service_completed asks the customer to confirm",
  getCustomerRequestNextAction("service_completed", "req_2")?.label.includes("تایید") === true
);

check(
  "disputed stays visible as an open request needing attention",
  isCustomerRequestOpen("disputed") === true &&
    getCustomerRequestNextAction("disputed", "req_3")?.attention === true
);

check("settled is not an open request", isCustomerRequestOpen("settled") === false);

check(
  "payment success is not treated as settlement",
  getCustomerRequestNextAction("payment_confirmed", "req_4")?.label.includes("تسویه") === false &&
    getCustomerRequestNextAction("waiting_settlement", "req_4")?.label.includes("تسویه") === true
);

check(
  "Dashboard links to existing payments page (no new finance surface)",
  dashboard.includes('href="/client/payments"') && dashboard.includes("تراکنش‌ها")
);

check(
  "Dashboard does not claim custodial escrow/wallet",
  !dashboard.includes("صندوق امانت") && !dashboard.includes("کیف پول")
);

check(
  "Dashboard shows a next-action line from the helper",
  dashboard.includes("getCustomerRequestNextAction") && dashboard.includes("قدم بعدی")
);

check(
  "Failed request load has a retry empty state",
  dashboard.includes("loadError") && dashboard.includes("تلاش مجدد")
);

// ── Mission 3: workflow-aware order classification ──────────────────────────
// v2_direct orders END at the specialist's service_completed declaration;
// legacy v1_escrow orders end at settled. The same status string must land
// in different buckets per generation — this was the «completed orders stay
// in Active» bug.

check(
  "v2_direct service_completed is COMPLETED for the customer (final declaration)",
  classifyCustomerOrder("service_completed", "v2_direct") === "completed" &&
    isCustomerRequestOpen("service_completed", "v2_direct") === false
);

check(
  "v1_escrow service_completed still awaits the customer (legacy semantics kept)",
  classifyCustomerOrder("service_completed", "v1_escrow") === "active" &&
    isCustomerRequestOpen("service_completed", "v1_escrow") === true &&
    classifyCustomerOrder("service_completed", null) === "active"
);

check(
  "v2_direct next action never asks the customer to confirm completion",
  getCustomerRequestNextAction("service_completed", "req_v2", "v2_direct")?.attention === false &&
    getCustomerRequestNextAction("service_completed", "req_v2", "v2_direct")?.label.includes("تایید کنید") === false
);

check(
  "v1 customer_confirmed/waiting_settlement are completed for the customer but active for the specialist",
  classifyCustomerOrder("customer_confirmed", "v1_escrow") === "completed" &&
    classifyCustomerOrder("waiting_settlement", "v1_escrow") === "completed" &&
    classifySpecialistRequestOrder("customer_confirmed", "v1_escrow") === "active" &&
    classifySpecialistRequestOrder("waiting_settlement", "v1_escrow") === "active" &&
    classifySpecialistRequestOrder("settled", "v1_escrow") === "completed"
);

check(
  "specialist side: v2 terminal states are finished, disputed is finished-but-flagged, in-flight stays active",
  classifySpecialistRequestOrder("service_completed", "v2_direct") === "completed" &&
    classifySpecialistRequestOrder("customer_confirmed", "v2_direct") === "completed" &&
    classifySpecialistRequestOrder("service_started", "v2_direct") === "active" &&
    classifySpecialistRequestOrder("service_completed", "v1_escrow") === "active" &&
    classifySpecialistRequestOrder("disputed", "v2_direct") === "disputed" &&
    classifySpecialistRequestOrder("cancelled", "v2_direct") === "cancelled" &&
    classifySpecialistRequestOrder(null, "v2_direct") === "active"
);

check(
  "booking buckets mirror the finished/active split on both sides",
  classifyBookingOrder("completed", "v2_direct") === "completed" &&
    classifyBookingOrder("waiting_confirmation", null) === "active" &&
    classifyBookingOrder("customer_confirmed", null) === "completed" &&
    classifyBookingOrder("cancelled", null) === "cancelled" &&
    classifyBookingOrder("rejected", null) === "cancelled" &&
    classifyBookingOrder("in_progress", null) === "active"
);

check(
  "status badge never says «منتظر تایید شما» for v2_direct contracts",
  getRequestStatusMeta("service_completed", "v2_direct").label !== "منتظر تایید شما" &&
    getRequestStatusMeta("service_completed", "v1_escrow").label === "منتظر تایید شما"
);

check(
  "cancelled is its own bucket for every generation and side",
  classifyCustomerOrder("cancelled", "v2_direct") === "cancelled" &&
    classifyCustomerOrder("cancelled", "v1_escrow") === "cancelled" &&
    classifySpecialistRequestOrder("cancelled", null) === "cancelled"
);

console.log("==================================================");
console.log(
  failed === 0
    ? `🎉 CUSTOMER DASHBOARD: ${passed}/${passed + failed} PASSED`
    : `⚠️ ${failed} FAILED, ${passed} passed`
);
process.exit(failed > 0 ? 1 : 0);
