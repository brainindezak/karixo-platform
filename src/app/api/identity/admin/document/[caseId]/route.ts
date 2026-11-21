import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { pool } from "@/db";
import { authorizeStoredFile } from "@/app/api/_lib/files";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { storageService } from "@/services/storage/storage-service";
import { identityStaff, identityError, reject } from "../../../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ caseId:string }> }) {
  try {
    const actor=await identityStaff(req);
    if(actor.response) return actor.response;
    if(await enforceRateLimit(req,"identity-review-document",{max:20,windowMs:60_000},actor.id)) return reject("RATE_LIMITED",429);
    const p=z.uuid().safeParse((await params).caseId);
    if(!p.success) return reject("NOT_FOUND",404);
    const {rows:[doc]}=await pool.query(`SELECT f.id FROM professional_credentials pc JOIN identity_verification_cases v ON v.id=pc.case_id
      JOIN verification_documents d ON d.id=pc.document_id JOIN specialist_profiles sp ON sp.id=d.specialist_id AND sp.user_id=v.user_id
      JOIN stored_files f ON d.file_url='/api/files/'||f.id::text AND f.owner_user_id=v.user_id AND f.visibility='private' AND f.bucket='documents'
      WHERE pc.case_id=$1`,[p.data]);
    if(!doc) return reject("NOT_FOUND",404);
    const file=await authorizeStoredFile(doc.id,{id:actor.id,role:actor.role,mustChangePassword:false});
    if(!file || file.visibility!=="private" || file.bucket!=="documents") return reject("NOT_FOUND",404);
    const signed=await storageService.getSignedUrl(file.objectKey,60,file.bucket);
    if(!signed || !signed.startsWith("https://")) return reject("FILE_UNAVAILABLE",503);
    await pool.query("INSERT INTO identity_staff_access_logs(actor_id,action,case_id) VALUES($1,'DOCUMENT_READ',$2)",[actor.id,p.data]);
    return NextResponse.redirect(signed,{status:302,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow"}});
  } catch(e) { return identityError(e); }
}
