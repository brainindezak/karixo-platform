import assert from "node:assert/strict";
import { test } from "node:test";
import { ZibalProvider } from "../../src/services/payment/zibal-provider";

// Transport only: this suite never contacts a gateway or validates a merchant.
test("Marketplace Zibal Verify requires HTTP and correlated provider evidence", async () => {
  const provider = new ZibalProvider({ merchantKey: "fixture-only" });
  const exact = { result: 100, status: 1, orderId: "persisted-attempt", amount: 105_000, refNumber: "54321" };
  const attempt = { gatewayRef: "12345", amount: 10_500, attemptId: exact.orderId };
  const original = globalThis.fetch;
  let calls = 0;
  try {
    assert.equal((await provider.verifyPayment({ ...attempt, attemptId: undefined })).success, false);
    for (const [body, status, accepted] of [
      [exact, 200, true], [{ ...exact, result: 201 }, 200, true], [{ result: 201 }, 200, false],
      [{ ...exact, status: 2 }, 200, false], [{ ...exact, orderId: "other-attempt" }, 200, false],
      [{ ...exact, amount: 10_500 }, 200, false], [{ ...exact, refNumber: null }, 200, false],
      [exact, 502, false], [{ result: 202 }, 200, false],
    ] as const) {
      globalThis.fetch = async (url, init) => {
        calls++;
        assert.equal(url, "https://gateway.zibal.ir/v1/verify");
        assert.deepEqual(JSON.parse(String(init?.body)), { merchant: "fixture-only", trackId: 12345 });
        assert.ok(init?.signal);
        return Response.json(body, { status });
      };
      const verified = await provider.verifyPayment(attempt);
      assert.equal(verified.success, accepted, JSON.stringify({ body, status }));
      assert.equal(verified.paidAmount, accepted ? 10_500 : undefined);
    }
    assert.equal(calls, 9);
  } finally { globalThis.fetch = original; }
});
