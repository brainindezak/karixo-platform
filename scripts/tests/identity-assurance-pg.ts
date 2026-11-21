import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import type { SQL } from "drizzle-orm";
import { IDENTITY_POLICY, canonicalIban, type IdentityClaim, videoThresholds } from "@/core/identity/domain";
import { SESSION_COOKIE, hashToken } from "@/app/api/_lib/session-manager";
import { recordStepUp } from "@/services/auth/step-up-service";
import { createOtpChallenge, verifyOtpChallenge } from "@/services/otp/otp-challenge-service";
import { IdentityAssurance, VIDEO_CONSENT } from "@/services/identity/assurance";
import { IdentityChanges } from "@/services/identity/changes";
import { decideAssurance, setStricterPolicy } from "@/services/identity/review";
import { syntheticApiIr } from "@/services/identity/apiir";
import { consumeAcceptedChangeSms, identityClaimFingerprint, identityFingerprint, recordAcceptedIdentitySms, recordPilotOtpProof } from "@/services/identity/otp-proof";
import { identityPayoutAllowed } from "@/services/identity/payout-gate";
import { SERVICE_RISK_PROFILES } from "@/db/service-risk";
import { NextRequest } from "next/server";

export async function runAssuranceFixtures(t:TestContext, pool:Pool, db:{execute(q:SQL):Promise<{rows:Record<string,unknown>[]}>}, key:Buffer, claim:IdentityClaim, staff:{id:string;token:string;tokenHash:string}) {
  const stageKey=Buffer.alloc(32,18);
  const people=await Promise.all(["video","settlement","corporate","change-nid-v2","change-phone-v2","second-reviewer","profession","out-of-scope"].map(async(id,i)=>{
    const phone=`0900000080${i}`,token=`synthetic-session-value-${randomUUID()}`, tokenHash=hashToken(token);
    const role=id==="second-reviewer"?"super_admin":["settlement","profession"].includes(id)?"specialist":"client";
    await pool.query("INSERT INTO users(id,phone,role,is_verified) VALUES($1,$2,$3,true)",[id,phone,role]);
    await pool.query("INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES($1,$1,$2,now()+interval '1 hour')",[id,tokenHash]);
    return {id,phone,role,token,tokenHash};
  }));
  const [video,settler,business,national,phone,reviewer,pro,other]=people;
  const first={...staff,role:"admin"};
  Object.assign(process.env,{IDENTITY_STAGING_USER_IDS:people.map((p)=>p.id).join(","),IDENTITY_STAGING_REVIEWER_IDS:[staff.id,reviewer.id].join(","),IDENTITY_STAGING_DECISION_IDS:[staff.id,reviewer.id].join(","),IDENTITY_CHANGE_ENCRYPTION_KEY:stageKey.toString("hex"),OTP_HMAC_SECRET:"fixture-hmac-otp-never-used-live"});
  await recordStepUp({userId:reviewer.id,method:"totp"});
  for (const p of people.filter((x)=>x!==reviewer)) {
    await recordPilotOtpProof({userId:p.id,role:p.role,phone:p.phone,token:p.token});
    await pool.query(`INSERT INTO identity_profiles(user_id,state,national_fingerprint,phone_fingerprint,claim_fingerprint,policy_version,verified_at,expires_at)
      VALUES($1,'VERIFIED',$2,$3,$4,$5,now(),now()+interval '1 day')`,[p.id,identityFingerprint(key,"national",`test-unique-${p.id}`),identityFingerprint(key,"phone",p.phone),identityClaimFingerprint(key,{...claim,mobile:p.phone}),IDENTITY_POLICY]);
  }
  await pool.query("INSERT INTO specialist_profiles(id,user_id) VALUES('identity-settler',$1),('identity-professional',$2)",[settler.id,pro.id]);
  const card=randomUUID(), card2=randomUUID();
  const makeIban=(tail:string)=>Array.from({length:98},(_,i)=>`IR${String(i).padStart(2,"0")}${"0".repeat(19)}${tail}`).find(canonicalIban)!;
  const iban=makeIban("009"), otherIban=makeIban("021");
  for (const [id,bank] of [[card,iban],[card2,otherIban]]) await pool.query(`INSERT INTO specialist_bank_cards(id,specialist_id,bank_name,card_holder_name,masked_pan,pan_hash,iban,verification_status)
    VALUES($1,'identity-settler','FIXTURE','FIXTURE','0000',$2,$3,'approved')`,[id,id,bank]);
  const fixture=(data:unknown)=>syntheticApiIr(async()=>Response.json({success:true,data}));
  await t.test("Scoped settlement: no mock grant, illegal owner/manual, wrong holder and card IDOR",async()=>{
    const p=new IdentityAssurance(pool,key,fixture(true));
    const request={kind:"SETTLEMENT",cardId:card,owner:"PERSON"} as const;
    await assert.rejects(()=>p.run(other,claim,randomUUID(),request,false),{code:"NOT_FOUND"});
    const result=await p.run(settler,claim,randomUUID(),request,false);
    assert.equal(result.status,"INCOMPLETE");
    const mismatch=await new IdentityAssurance(pool,key,fixture(false)).run(settler,claim,randomUUID(),{...request,cardId:card2},true);
    assert.equal(mismatch.status,"MISMATCH");
    assert.equal((await p.run(settler,claim,randomUUID(),{...request,owner:"BUSINESS"},false)).status,"MANUAL_REVIEW");
    Object.assign(process.env,{IDENTITY_ENFORCE_STAGING_SETTLEMENT:"true"});
    assert.equal(await identityPayoutAllowed(db,settler.id,card,iban),false);
    // Direct SQL marks a pre-existing trusted-evidence fixture to exercise the
    // predicate, not the provider or a grant through the app.
    await pool.query("UPDATE identity_verification_cases SET status='VERIFIED',valid_until=now()+interval '1 hour' WHERE id=$1",[result.caseId]);
    assert.equal(await identityPayoutAllowed(db,settler.id,card,iban),false,"case status alone cannot authorize");
    await pool.query("UPDATE identity_verification_steps SET status='VERIFIED',source='apiir-live' WHERE case_id=$1 AND step='iban'",[result.caseId]);
    await pool.query("INSERT INTO identity_verification_steps(case_id,step,source,status,reason) VALUES($1,'iban_info','apiir-live','VERIFIED','SQL_TEST_FIXTURE')",[result.caseId]);
    await pool.query("INSERT INTO identity_provider_requests(case_id,step) VALUES($1,'iban_info')",[result.caseId]);
    await pool.query("INSERT INTO identity_provider_results(case_id,step,http_status) VALUES($1,'iban_info',200)",[result.caseId]);
    assert.equal(await identityPayoutAllowed(db,settler.id,card,iban),true);
    const connection=await pool.connect();
    try {
      await connection.query("BEGIN");
      await connection.query("UPDATE users SET phone='09000000915' WHERE id=$1",[settler.id]);
      assert.equal(await identityPayoutAllowed(drizzle(connection),settler.id,card,iban),false,"legacy phone mutation invalidates ownership proof");
    } finally { await connection.query("ROLLBACK");connection.release(); }
    assert.equal(await identityPayoutAllowed(db,settler.id,card2,otherIban),false,"new card needs its own proof");
    assert.equal(await identityPayoutAllowed(db,settler.id,card,otherIban),false,"routing snapshot changes do not inherit");
    await decideAssurance(pool,first,result.caseId,"SUSPEND","SECURITY");
    assert.equal(await identityPayoutAllowed(db,settler.id,card,iban),false);
    await pool.query("UPDATE identity_profiles SET version=version+1 WHERE user_id=$1",[settler.id]);
    assert.equal(await identityPayoutAllowed(db,settler.id,card,iban),false);
    delete process.env.IDENTITY_ENFORCE_STAGING_SETTLEMENT;
  });
  await t.test("Business queue claims once, clears ciphertext, and cannot infer authority from membership", async()=>{
    const calls:string[]=[];
    const company="14000567670";
    const adapter=syntheticApiIr(async(url)=>{
      const op=String(url).split("/").at(-1)!;
      calls.push(op);
      const data=op==="CompanyInfo"?{nationalID:company,active:true}:op==="CompanySignatories"?{signholders:{obligatorySignature:[{personID:claim.nationalCode}],normalSignature:[],obligatoryAndNormalSignature:[]}}:op==="CompanyNewspapers"?[{nationalID:company,publicationDate:"1400/1/1",newsID:1,description:"fixture only"}]:{boardMembers:[],shareHolders:[]};
      return Response.json({success:true,data});
    });
    const p=new IdentityAssurance(pool,key,adapter,stageKey);
    const params={kind:"BUSINESS",company,purpose:"JOINT_SIGNATURE"} as const;
    const idem=randomUUID();
    const [a,b]=await Promise.all([p.run(business,claim,idem,params,false),p.run(business,claim,idem,params,false)]);
    assert.equal(a.caseId,b.caseId); assert.equal(a.status,"PENDING");assert.deepEqual(calls,[]);
    const queued=(await pool.query("SELECT job_ciphertext FROM identity_verification_cases WHERE id=$1",[a.caseId])).rows[0];
    assert.equal(queued.job_ciphertext.includes(Buffer.from(company)),false);
    const finished=(await Promise.all([p.workOneBusiness(),p.workOneBusiness()])).filter(Boolean);
    assert.equal(finished.length,1); assert.equal(finished[0]?.status,"MANUAL_REVIEW");
    assert.deepEqual(calls,["CompanyInfo","CompanySignatories","CompanyNewspapers","CompanyMembers"]);
    assert.equal((await pool.query("SELECT job_ciphertext FROM identity_verification_cases WHERE id=$1",[a.caseId])).rows[0].job_ciphertext,null);
    const stale=await p.run(business,claim,randomUUID(),{...params,purpose:"CONTRACT"},false);
    await pool.query("UPDATE identity_verification_cases SET created_at=now()-interval '3 minutes' WHERE id=$1",[stale.caseId]);
    assert.equal((await p.cleanupAbandoned()).jobs,1);
    assert.equal(await p.workOneBusiness(),null);
  });
  await t.test("Video phrase/session binding, IDOR, expiry and clip replay on PostgreSQL",async()=>{
    const provider=fixture({isPassed:true,isMatch:true,isLiveness:true,isSpeechMatched:true,matchingScore:91,livenessScore:91,speechScore:70});
    const p=new IdentityAssurance(pool,key,provider), phrase="جملهٔ امن آزمایشی برای ضبط";
    const media=Buffer.concat([Buffer.from([0x1a,0x45,0xdf,0xa3]),Buffer.from("webm"),Buffer.alloc(28)]).toString("base64");
    const prepare=async(expired:boolean)=>{
      const id=randomUUID();
      await pool.query(`INSERT INTO identity_verification_cases(id,user_id,profile_version,idempotency_key,claim_fingerprint,policy_version,consent_version,status,kind,scope,session_id)
        SELECT $1,user_id,version,$2,claim_fingerprint,policy_version,$3,'PENDING','VIDEO','fixture',$4 FROM identity_profiles WHERE user_id=$4`,[id,randomUUID(),VIDEO_CONSENT,video.id]);
      await pool.query(`INSERT INTO biometric_verification_sessions(case_id,phrase_fingerprint,expires_at,thresholds) VALUES($1,$2,now()+make_interval(secs=>$3),$4)`,[id,identityFingerprint(key,"phrase",`${id}:${phrase}`),expired?-2:120,videoThresholds]);
      return id;
    };
    const expired=await prepare(true);
    assert.equal((await p.submitVideo(video,claim,expired,phrase,"Test99",media,"video/webm")).status,"EXPIRED");
    const current=await prepare(false);
    await assert.rejects(()=>p.submitVideo(other,claim,current,phrase,"Test99",media,"video/webm"),{code:"NOT_FOUND"});
    await assert.rejects(()=>p.submitVideo(video,claim,current,"wrong phrase","Test99",media,"video/webm"),{code:"SCOPE_INVALID"});
    assert.equal((await p.submitVideo(video,claim,current,phrase,"Test99",media,"video/webm")).status,"INCOMPLETE");
    assert.equal((await p.submitVideo(video,claim,current,phrase,"Test99",media,"video/webm")).status,"INCOMPLETE");
    assert.equal((await pool.query("SELECT matching FROM identity_provider_results WHERE case_id=$1",[current])).rows[0].matching,"91");
    const again=await prepare(false);
    await assert.rejects(()=>p.submitVideo(video,claim,again,phrase,"Test99",media,"video/webm"),{code:"CLIP_REPLAYED"});
    assert.equal((await p.cancelVideo(video,again)).status,"CANCELLED");
  });
  await t.test("Private professional document reuse retains existing security and never overrides provider outcomes",async()=>{
    const file=randomUUID(),doc=randomUUID();
    const slug=SERVICE_RISK_PROFILES.find((r)=>r.risk==="LOW"&&r.allowExperiential&&!r.requiresLicense)!.slug;
    await pool.query(`INSERT INTO stored_files(id,owner_user_id,bucket,object_key,folder,content_type,byte_size,visibility) VALUES($1,$2,'documents',$3,'documents','application/pdf',20,'private')`,[file,pro.id,`documents/${file}.pdf`]);
    await pool.query(`INSERT INTO verification_documents(id,specialist_id,document_type,file_url,status) VALUES($1,'identity-professional','certificate',$2,'approved')`,[doc,`/api/files/${file}`]);
    const p=new IdentityAssurance(pool,key,fixture(true));
    const form={kind:"PROFESSIONAL",service:slug,credential:"DOCUMENT",documentId:doc} as const;
    await assert.rejects(()=>p.run(settler,claim,randomUUID(),form,false),{code:"NOT_FOUND"});
    const r=await p.run(pro,claim,randomUUID(),form,false);
    assert.equal(r.status,"MANUAL_REVIEW");
    const fileHandler=await import("@/app/api/identity/admin/document/[caseId]/route");
    const request=new NextRequest(`https://example.invalid/api/identity/admin/document/${r.caseId}`,{headers:{cookie:`${SESSION_COOKIE}=${settler.token}`}});
    assert.equal((await fileHandler.GET(request,{params:Promise.resolve({caseId:r.caseId})})).status,403);
    assert.equal((await decideAssurance(pool,first,r.caseId,"ACCEPT_DOCUMENT","EVIDENCE")).status,"MANUAL_REVIEW");
    await assert.rejects(()=>decideAssurance(pool,first,r.caseId,"ACCEPT_DOCUMENT","EVIDENCE"),{code:"STATE_CONFLICT"});
    await assert.rejects(()=>setStricterPolicy(pool,first,slug,"SAFETY"),{code:"SCOPE_INVALID"});
    await setStricterPolicy(pool,reviewer,slug,"SAFETY");
    const stricter=await p.run(pro,claim,randomUUID(),form,false);
    await assert.rejects(()=>decideAssurance(pool,first,stricter.caseId,"ACCEPT_DOCUMENT","EVIDENCE"),{code:"STATE_CONFLICT"});
  });
  await t.test("Formal change needs separate reviewers and new proof; wrong/synthetic OTP or provider cannot apply",async()=>{
    // National change compares the old verified fingerprint; proposed code is
    // independent from the owner's old fixture proof.
    const p=new IdentityChanges(pool,key,stageKey,fixture(true));
    const opened=await p.request(national,"NATIONAL_CODE","LEGAL_UPDATE",claim);
    assert.equal((await pool.query("SELECT state FROM identity_profiles WHERE user_id=$1",[national.id])).rows[0].state,"CHANGE_REVIEW");
    await assert.rejects(()=>p.reverify(national,opened.id,randomUUID()),{code:"STATE_CONFLICT"});
    await p.review(first,opened.id,"RECOMMEND_CHANGE","IDENTITY");
    await assert.rejects(()=>p.review(first,opened.id,"CONFIRM_CHANGE","IDENTITY"),{code:"STATE_CONFLICT"});
    await p.review(reviewer,opened.id,"CONFIRM_CHANGE","IDENTITY");
    await assert.rejects(()=>p.reverify(other,opened.id,randomUUID()),{code:"NOT_FOUND"});
    const idem=randomUUID();
    assert.equal((await p.reverify(national,opened.id,idem)).status,"INCOMPLETE");
    assert.equal((await p.reverify(national,opened.id,idem)).status,"INCOMPLETE");
    assert.equal((await p.list(national))[0].state,"REVERIFY_REQUIRED");
    await p.review(first,opened.id,"REJECT","EVIDENCE");
    assert.equal((await pool.query("SELECT state FROM identity_profiles WHERE user_id=$1",[national.id])).rows[0].state,"UNVERIFIED");
    const next=await p.request(phone,"PHONE","CORRECTION",claim,"09000000899");
    await p.review(first,next.id,"RECOMMEND_CHANGE","IDENTITY"); await p.review(reviewer,next.id,"CONFIRM_CHANGE","IDENTITY");
    await assert.rejects(()=>p.sendPhoneOtp(phone,next.id),{code:"SCOPE_INVALID"});
    assert.equal((await p.reverify(phone,next.id,randomUUID(),"654321")).status,"INCOMPLETE");
    assert.equal((await pool.query("SELECT phone FROM users WHERE id=$1",[phone.id])).rows[0].phone,phone.phone);
  });
  await t.test("Existing OTP engine rejects wrong, expired and replay; valid challenge is one-use",async()=>{
    const dummy="09000000990", purpose="identity-fixture-only";
    const first=await createOtpChallenge({phone:dummy,purpose,code:"123456"});
    assert.equal((await verifyOtpChallenge({phone:dummy,purpose,code:"654321"})).valid,false);
    await pool.query("UPDATE otp_challenges SET expires_at=now()-interval '1 minute' WHERE id=$1",[first.id]);
    assert.equal((await verifyOtpChallenge({phone:dummy,purpose,code:"123456"})).valid,false);
    await createOtpChallenge({phone:dummy,purpose,code:"123456"});
    assert.equal((await verifyOtpChallenge({phone:dummy,purpose,code:"123456"})).valid,true);
    assert.equal((await verifyOtpChallenge({phone:dummy,purpose,code:"123456"})).valid,false);
  });
  await t.test("Production-style OTP provenance requires one-use upstream acceptance, not a successful mock challenge",async()=>{
    const uid=other.id, candidate=other.phone, challenged=await createOtpChallenge({phone:candidate,purpose:"login",code:"123456"});
    await pool.query("DELETE FROM identity_otp_session_proofs WHERE session_id=$1",[uid]);
    const verify=await verifyOtpChallenge({phone:candidate,purpose:"login",code:"123456"});
    assert.equal(verify.challengeId,challenged.id);
    await recordPilotOtpProof({userId:uid,role:other.role,phone:candidate,token:other.token,challengeId:verify.challengeId});
    assert.equal((await pool.query("SELECT 1 FROM identity_otp_session_proofs WHERE session_id=$1",[uid])).rowCount,0);
    const accepted=await createOtpChallenge({phone:candidate,purpose:"login",code:"123456"});
    await pool.query("INSERT INTO identity_otp_deliveries(challenge_id) VALUES($1)",[accepted.id]);
    const second=await verifyOtpChallenge({phone:candidate,purpose:"login",code:"123456"});
    await recordPilotOtpProof({userId:uid,role:other.role,phone:candidate,token:other.token,challengeId:second.challengeId});
    assert.equal((await pool.query("SELECT live_delivery FROM identity_otp_session_proofs WHERE session_id=$1",[uid])).rows[0].live_delivery,true);
    assert.equal((await pool.query("SELECT 1 FROM identity_otp_deliveries WHERE challenge_id=$1",[accepted.id])).rowCount,0);
    const purpose="ic-fixture-only";
    const change=await createOtpChallenge({phone:candidate,purpose,code:"123456"});
    assert.equal(await consumeAcceptedChangeSms(pool,change.id,candidate,purpose),false);
    assert.equal(await recordAcceptedIdentitySms(pool,change.id),true);
    assert.equal((await verifyOtpChallenge({phone:candidate,purpose,code:"123456"})).valid,true);
    assert.equal(await consumeAcceptedChangeSms(pool,change.id,candidate,"ic-foreign-fixture"),false);
    assert.equal(await consumeAcceptedChangeSms(pool,change.id,candidate,purpose),true);
    assert.equal(await consumeAcceptedChangeSms(pool,change.id,candidate,purpose),false);
  });
  await t.test("Performance sample for Basic vs scoped status and paged auditor handler",async()=>{
    const admin=await import("@/app/api/identity/admin/route");
    const basic=await import("@/app/api/identity/me/route");
    const assurance=await import("@/app/api/identity/assurance/route");
    for (const [name,fn,path,cookie] of [["basic",basic.GET,"/api/identity/me",video.token],["assurance",assurance.GET,"/api/identity/assurance",video.token],["staff",admin.GET,"/api/identity/admin?kind=VIDEO",reviewer.token]] as const) {
      const samples:number[]=[];
      for(let i=0;i<20;i++) { const time=performance.now();const result=await fn(new NextRequest(`https://example.invalid${path}`,{headers:{cookie:`${SESSION_COOKIE}=${cookie}`}}));assert.equal(result.status,200);samples.push(performance.now()-time); }
      samples.sort((a,b)=>a-b);console.log(`identity fixture benchmark ${name}: n=${samples.length} p50=${samples[9].toFixed(2)}ms p95=${samples[18].toFixed(2)}ms`);
    }
  });
}
