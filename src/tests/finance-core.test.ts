import { calculateFees } from "@/core/finance/fee-engine";
import { assertPaymentTransition } from "@/core/finance/state-machine";

let passed = 0;
function check(name: string, ok: boolean) {
  if (!ok) throw new Error(`FAILED: ${name}`);
  passed++;
  console.log(`✅ ${name}`);
}

check("fee engine uses exact minor-unit arithmetic", (() => {
  const result = calculateFees(BigInt(10_000_000), {
    version: 1, currency: "IRR", customerRateMinor: BigInt(0), specialistRateMinor: BigInt(0),
    platformRateBps: 300, minimumFeeMinor: BigInt(0), maximumFeeMinor: null,
  });
  return result.customerFeeMinor === BigInt(300_000) && result.totalPayableMinor === BigInt(10_300_000) && result.specialistNetMinor === BigInt(10_000_000);
})());

check("minimum and maximum fee bounds are enforced", (() => {
  const result = calculateFees(BigInt(100), {
    version: 2, currency: "IRR", customerRateMinor: BigInt(0), specialistRateMinor: BigInt(0),
    platformRateBps: 100, minimumFeeMinor: BigInt(50), maximumFeeMinor: BigInt(60),
  });
  return result.customerFeeMinor === BigInt(50);
})());

let rejected = false;
try { assertPaymentTransition("refunded", "paid"); } catch { rejected = true; }
check("illegal payment transition is rejected", rejected);

console.log(`FINANCE CORE: ${passed} passed`);
