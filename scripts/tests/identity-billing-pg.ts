import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { Pool } from "pg";
import { readFileSync } from "node:fs";
import { billingTerms } from "@/core/identity/billing";
import { result,type IdentityClaim } from "@/core/identity/domain";
import { IdentityBilling,type InvoiceGateway } from "@/services/identity/billing";
import { approveRefundReview,billingReport,publishTariff,recordInvoiceCost,setBillingControl } from "@/services/identity/billing-admin";
import { syntheticApiIr,type IdentityProvider } from "@/services/identity/apiir";
import { identityFingerprint } from "@/services/identity/otp-proof";
import { ZibalProvider } from "@/services/payment/zibal-provider";

export async function runBillingFixtures(t:TestContext,pool:Pool,key:Buffer,claim:IdentityClaim) {
  const encryption=Buffer.alloc(32,2),billing=new IdentityBilling(pool,key,encryption);
  // Fixture-only privilege test. Real enrollment still needs an owner-provisioned marker.
  await pool.query("CREATE SCHEMA IF NOT EXISTS karixo_ops; CREATE TABLE IF NOT EXISTS karixo_ops.managed_target (fixture bool); CREATE ROLE karixo_identity_job NOLOGIN");
  await pool.query(readFileSync("deploy/gerdoo/identity-billing-grants.sql","utf8"));
  const restricted=new Pool({host:pool.options.host,user:pool.options.user,database:pool.options.database,options:"-c role=karixo_identity_job",max:2});
  const privateJob=new IdentityBilling(restricted,key,encryption);
  try {
  await pool.query("INSERT INTO users(id,phone,role,is_verified) VALUES ('fixture-owner','09000002808','super_admin',true),('fixture-finance','09000002809','financial_manager',true)");
  const actors=await Promise.all(["success","partial","expired","wrong","revoked","ambiguous"].map(async (suffix,i)=>{
    const id=`bill-${suffix}`,tokenHash=`billing-test-session-${suffix}`,phone=`0900000280${i}`;
    await pool.query("INSERT INTO users(id,phone,role,is_verified) VALUES($1,$2,'client',true)",[id,phone]);
    await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$1,$2,now()+interval '1 day')",[id,tokenHash]);
    await pool.query("INSERT INTO identity_otp_session_proofs(session_id,phone_fingerprint,issued_at,live_delivery) VALUES($1,$2,now(),true)",[id,identityFingerprint(key,"phone",phone)]);
    return {id,tokenHash};
  }));
  const [success,partial,expired,wrong,revoked,ambiguous]=actors;
  const expiry=new Date(Date.now()+3_600_000).toISOString();
  const tariff=(operation:string,amount:number)=>publishTariff(pool,"fixture-owner",{operation,amount,label:operation,enabled:true,source:"CONTRACT",reference:"fixture-contract",failedCharge:"UNKNOWN",validUntil:expiry});
  const controls=(reported:number,execution=true)=>setBillingControl(pool,"fixture-owner",{sales:true,execution,reported,minimum:20,reference:"fixture-report",topup:reported||null,topupAt:reported?new Date().toISOString():null});
  let calls=0,created=0,verified=0,track=400,ref=800;
  const gateway:InvoiceGateway={async createIdentityCheckout(){created++;return String(++track);},async verifyIdentityCheckout(){verified++;return {kind:"confirmed",reference:String(++ref)};}};
  // Explicit trust-bound test double. Nothing contacts API.ir and this is not
  // evidence about the provider. The synthetic adapter remains non-promoting.
  const inert=syntheticApiIr(async()=>{throw Error("UNEXPECTED_TRANSPORT");});
  const good:IdentityProvider={...inert,async verifyMobileOwnership(){calls++;return result("VERIFIED","FIXTURE_ONLY","apiir-live");},
    async fetchIdentityInformation(){calls++;return result("VERIFIED","FIXTURE_ONLY","apiir-live");}};
  const quote=async(actor:typeof success)=>{const id=await billing.quote(actor,claim,()=>true);assert.ok(id);return id;};
  const checkout=(actor:typeof success,id:string,g:InvoiceGateway=gateway)=>billing.checkout(actor,id,billingTerms,g,"https://staging.invalid/callback",()=>true);
  const read=async(actor:typeof success,id:string)=>{const row=await billing.view(actor.id,id);assert.ok(row);return row;};
  let first:string;
  await t.test("Missing grants or tariffs and low credit block sales; no prepayment dispatch",async()=>{
    await controls(1000);assert.equal(await billing.workOne(good),null);
    await assert.rejects(()=>billing.quote(success,claim,()=>false),{code:"CAPABILITY_NOT_READY"});
    await assert.rejects(()=>quote(success),{code:"TARIFF_UNCONFIRMED"});
    await tariff("Shahkar",100);await tariff("PersonInfo",50);
    await controls(50);await assert.rejects(()=>quote(success),{code:"CREDIT_LOW"});await controls(1000);
    const both=await Promise.all([quote(success),quote(success)]);assert.equal(both[0],both[1]);first=both[0];
    assert.equal((await read(success,first)).total,150);
    assert.equal(await billing.workOne(good),null);assert.equal(calls,0);
  });
  await t.test("One immutable checkout; later tariffs and duplicate callbacks cannot change amount or dispatch twice; IDOR",async()=>{
    await tariff("Shahkar",120);
    assert.equal(await billing.view(partial.id,first),null);
    await assert.rejects(()=>checkout(partial,first),{code:"NOT_FOUND"});
    await assert.rejects(()=>billing.reconcileOwned(partial.id,first,gateway),{code:"NOT_FOUND"});
    const g:InvoiceGateway={...gateway,createIdentityCheckout(id,amount,url){assert.equal(amount,150);return gateway.createIdentityCheckout(id,amount,url);}};
    await Promise.all([checkout(success,first,g),checkout(success,first,g)]);assert.equal(created,1);
    await Promise.all([billing.confirm("401",gateway),billing.confirm("401",gateway)]);assert.equal(verified,1);
    assert.equal((await read(success,first)).status,"QUEUED");
    await controls(1000,false);assert.equal(await billing.workOne(good),null);assert.equal(calls,0);await controls(1000);
    await Promise.all([privateJob.workOne(good),privateJob.workOne(good)]);assert.equal(calls,2);
    const row=await read(success,first);assert.equal(row.status,"FINISHED");assert.ok(row.case_id);assert.equal(row.paid_amount,150);
    assert.deepEqual(row.items.map(i=>[i.unit_amount,i.status,i.actual_cost]),[[100,"SUCCEEDED",null],[50,"SUCCEEDED",null]]);
    assert.equal(await billing.quote(success,claim,()=>false),null);
  });
  await t.test("Provider outage leaves unknown cost and skips the dependent item; reconciliation and refund review are deduplicated",async()=>{
    const id=await quote(partial);assert.equal((await read(partial,id)).total,170);await checkout(partial,id);await billing.confirm(String(track),gateway);
    const outage={...good,async verifyMobileOwnership(){calls++;throw Error("FIXTURE_TIMEOUT");}};
    await billing.workOne(outage);await billing.workOne(outage);assert.equal(calls,3);
    const row=await read(partial,id);
    assert.deepEqual(row.items.map(i=>[i.status,i.actual_cost,i.refund_status]),[["PROVIDER_UNAVAILABLE",null,"NONE"],["CANCELLED",0,"ELIGIBLE"]]);
    await assert.rejects(()=>quote(partial),{code:"PREVIOUS_COST_UNRESOLVED"});
    await recordInvoiceCost(pool,"fixture-finance",row.items[0].id,120,"fixture-cost");
    await assert.rejects(()=>recordInvoiceCost(pool,"fixture-finance",row.items[0].id,0,"fixture-cost"),{code:"COST_ALREADY_RECORDED_OR_INELIGIBLE"});
    await approveRefundReview(pool,"fixture-owner",row.items[1].id,"fixture-refund");
    await assert.rejects(()=>approveRefundReview(pool,"fixture-owner",row.items[1].id,"fixture-refund"),{code:"REFUND_ALREADY_REVIEWED_OR_INELIGIBLE"});
    const updated=await read(partial,id);assert.equal(updated.items[1].refund_status,"REFUND_PENDING");
    assert.equal(updated.items[1].refunded_amount,0);
    assert.equal(updated.items.reduce((n,i)=>n+(i.actual_cost??0),0)+updated.items[1].unit_amount,updated.paid_amount);
    const report=await billingReport(pool,{user:partial.id,operation:"PersonInfo",status:"FINISHED",from:null,before:null});
    assert.equal(report.orders.length,1);assert.equal(report.control.provenance,"UNVERIFIED_MANUAL");
  });
  await t.test("Expired and revoked checkout never dispatch; late verified money is recorded, not silently dropped",async()=>{
    const id=await quote(expired);await checkout(expired,id);
    await pool.query("UPDATE identity_invoices SET expires_at=now()-interval '1 second' WHERE id=$1",[id]);
    await billing.confirm(String(track),gateway);const late=await read(expired,id);assert.equal(late.status,"FINISHED");assert.equal(late.paid_amount,170);
    assert.ok(late.items.every(i=>i.status==="CANCELLED"&&i.refund_status==="ELIGIBLE"));
    const rid=await quote(revoked);await checkout(revoked,rid);await billing.confirm(String(track),gateway);
    await pool.query("UPDATE sessions SET revoked_at=now() WHERE id=$1",[revoked.id]);
    await billing.workOne(good);assert.equal(calls,3);assert.ok((await read(revoked,rid)).items.every(i=>i.actual_cost===0));
  });
  await t.test("Zibal Verify uses exact Rial amount, order, paid status and reference (mock transport only)",async()=>{
    const id=await quote(wrong);await checkout(wrong,id);
    const original=globalThis.fetch;
    let amount=170, status=1, returned=id, reference:unknown="9987";
    globalThis.fetch=async(url,init)=>{
      assert.equal(url,"https://gateway.zibal.ir/v1/verify");assert.deepEqual(JSON.parse(String(init?.body)),{trackId:track,merchant:"fixture-merchant"});
      return Response.json({result:100,status,orderId:returned,amount,refNumber:reference});
    };
    try{
      const zibal=new ZibalProvider({merchantKey:"fixture-merchant"});
      await billing.confirm(String(track),zibal);assert.equal((await read(wrong,id)).status,"PAYMENT_REVIEW");
      assert.equal((await read(wrong,id)).paid_amount,null);
      amount=1700;status=2;assert.deepEqual(await zibal.verifyIdentityCheckout(String(track),id,170),{kind:"review"});
      status=1;returned="wrong-id";assert.deepEqual(await zibal.verifyIdentityCheckout(String(track),id,170),{kind:"review"});
      returned=id;reference=null;assert.deepEqual(await zibal.verifyIdentityCheckout(String(track),id,170),{kind:"review"});
      reference="9987";await billing.reconcileStaff("fixture-owner",id,zibal);assert.equal((await read(wrong,id)).status,"QUEUED");
      await pool.query("UPDATE identity_invoices SET expires_at=now()-interval '1 second' WHERE id=$1",[id]);await billing.workOne(good);
    }finally{globalThis.fetch=original;}
  });
  await t.test("Abandoned dispatch is frozen for review, and audit preserves consent and money evidence",async()=>{
    await controls(1000);
    const id=await quote(ambiguous);await checkout(ambiguous,id);await billing.confirm(String(track),gateway);
    await pool.query("UPDATE identity_invoices SET status='PROCESSING',payload=NULL,changed_at=now()-interval '11 minutes' WHERE id=$1",[id]);
    await pool.query("UPDATE identity_invoice_items SET status='PROCESSING',dispatched_at=now() WHERE invoice_id=$1 AND operation='Shahkar'",[id]);
    await billing.workOne(good);await billing.workOne(good);assert.equal(calls,3);
    assert.deepEqual((await read(ambiguous,id)).items.map(i=>[i.status,i.actual_cost]),[["MANUAL_REVIEW",null],["CANCELLED",0]]);
    const events=(await pool.query("SELECT action FROM financial_audit_logs WHERE entity_id=$1 ORDER BY created_at",[id])).rows.map(i=>i.action);
    assert.deepEqual(events,["IDENTITY_QUOTE","IDENTITY_CHECKOUT_RESERVED","IDENTITY_GATEWAY_CREATED","IDENTITY_PAID_AND_QUEUED","IDENTITY_DISPATCH_UNKNOWN"]);
    assert.equal((await pool.query("SELECT consented_at IS NOT NULL consent, payload IS NULL purged FROM identity_invoices WHERE id=$1",[id])).rows[0].consent,true);
  });
  await t.test("Private identity worker has no tariff write, payment evidence write or general queue permissions",async()=>{
    await assert.rejects(()=>restricted.query("UPDATE identity_tariffs SET unit_amount=1"),{code:"42501"});
    await assert.rejects(()=>restricted.query("UPDATE identity_invoices SET paid_amount=total"),{code:"42501"});
    await assert.rejects(()=>restricted.query("SELECT * FROM release_jobs"),{code:"42501"});
    await assert.rejects(()=>restricted.query("DELETE FROM financial_audit_logs"),{code:"42501"});
  });
  } finally { await restricted.end(); }
}
