import { NextResponse, type NextRequest } from "next/server";
import { enforceRateLimit } from "@/app/api/_lib/rate-limit";
import { reject } from "../../_shared";
import { billingRuntime } from "../_configuration";

export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
  const config=await billingRuntime();
  if(!config?.gateway)return reject("NOT_FOUND",404);
  const track=req.nextUrl.searchParams.getAll("trackId");
  if(track.length!==1||!(/^[1-9]\d{0,15}$/).test(track[0]))return reject("INVALID_REFERENCE",400);
  const limit=await enforceRateLimit(req,"identity-zibal-callback",{max:12,windowMs:60000},track[0]);
  if(limit)return limit;
  // Browser success/order/amount flags are not settlement evidence. The
  // recorded track is verified server-to-server against the invoice snapshot.
  try{await config.service.confirm(track[0],config.gateway);}catch{return reject("BILLING_UNAVAILABLE",503);}
  return NextResponse.redirect(`${config.origin}/identity-verification`,{status:303,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
