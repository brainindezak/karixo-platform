import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ZarinPalProvider } from '../../src/services/payment/zarinpal-provider';

const authority = 'S' + '1'.repeat(35);
const adapter = new ZarinPalProvider({ merchantId: 'fixture-only', sandbox: true, callbackUrl: 'https://fixture.invalid/callback' });

test('ZarinPal fixture: explicit IRR on create, same rial amount on verify; no synthetic paid amount', async (t) => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'error'); assert.ok(init.signal);
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json({ data: url.endsWith('request.json') ? { code: 100, authority } : { code: 101 } });
  });
  const created = await adapter.createPayment({ amount: 1200, requestId: 'fixture' });
  const verified = await adapter.verifyPayment({ amount: 1200, gatewayRef: authority });
  assert.equal(created.redirectUrl, `https://sandbox.zarinpal.com/pg/StartPay/${authority}`);
  assert.equal(verified.success, true); assert.equal(verified.paidAmount, undefined);
  assert.deepEqual(calls.map(call => call.url), ['https://sandbox.zarinpal.com/pg/v4/payment/request.json', 'https://sandbox.zarinpal.com/pg/v4/payment/verify.json']);
  assert.equal(calls[0].body.currency, 'IRR'); assert.equal(calls[0].body.amount, 12000);
  assert.deepEqual(calls[1].body, { merchant_id: 'fixture-only', amount: 12000, authority });
});

test('ZarinPal fixture: unsafe amounts and forged callback values fail closed; 5xx is not a declined payment', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ errors: { message: 'private error details' }, data: { code: 100, authority } }, { status: 503 }));
  assert.equal((await adapter.createPayment({ amount: Number.MAX_SAFE_INTEGER, requestId: 'bad' })).errorCode, 'invalid_request');
  assert.equal((await adapter.verifyPayment({ amount: 1000.5, gatewayRef: authority })).errorCode, 'invalid_request');
  assert.equal((await adapter.parseCallback({ Authority: '../../other', Status: 'OK' })).success, false);
  assert.equal(mock.mock.callCount(), 0);
  const result = await adapter.verifyPayment({ amount: 1200, gatewayRef: authority });
  assert.equal(result.errorCode, 'provider_unavailable');
  assert.doesNotMatch(JSON.stringify(result), /private error details/);
  assert.equal((await adapter.createPayment({ amount: 1200, requestId: 'fixture' })).success, false);
});
