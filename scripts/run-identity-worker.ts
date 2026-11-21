import pg from "pg";
import { managedPgConfig, safePgCode } from "./managed-postgres.mjs";
import { managedTargetQuery, matchesManagedEndpoint, parseManagedTargetId } from "./managed-target.mjs";
import { apiIrForStaging, apiIrGrant } from "../src/services/identity/apiir";
import { IdentityAssurance } from "../src/services/identity/assurance";
import { identityTargetAttested,pilotEnvironment,pilotFingerprintKey } from "../src/services/identity/pilot-config";
import { changeKey } from "../src/services/identity/sealed";

// Private scheduler invocation, not an HTTP endpoint. Target enrollment and TLS
// are required even when running cleanup without live Provider authorization.
async function main() {
  const [mode,...args]=process.argv.slice(2);
  if(args.length || (mode!=="cleanup" && mode!=="deliver") || !pilotEnvironment(process.env) || process.env.NODE_ENV!=="production" || process.env.IDENTITY_BUSINESS_WORKER!=="staging-only" || process.env.DATABASE_SSL!=="verify-full" || process.env.NODE_TLS_REJECT_UNAUTHORIZED==="0") throw Error("IDENTITY_WORKER_DISABLED");
  const target=parseManagedTargetId(process.env.KARIXO_MANAGED_TARGET_ID);
  const config=managedPgConfig(process.env.DATABASE_URL??"");
  const key=pilotFingerprintKey(process.env);
  const secret=key && changeKey(process.env,key);
  if(!target || !config.database || !/^[\w-]*staging[\w-]*$/i.test(config.database) || !matchesManagedEndpoint(config,process.env.KARIXO_MANAGED_TARGET_ENDPOINT) || !key || !secret) throw Error("IDENTITY_WORKER_TARGET_REQUIRED");
  if(mode==="deliver" && !( ["CompanyInfo","CompanyMembers","CompanySignatories","CompanyNewspapers"] as const).every((op)=>apiIrGrant(process.env,op))) throw Error("BUSINESS_PROVIDER_NOT_APPROVED");
  const pool=new pg.Pool({...config,max:1,statement_timeout:12000,query_timeout:16000});
  pool.on("error",()=>console.error("[identity-worker] connection lost"));
  try {
    const proof=await pool.query(managedTargetQuery(target,config.database,config.user));
    const privilege=await pool.query("SELECT rolsuper FROM pg_roles WHERE rolname=current_user");
    if(proof.rows[0]?.matched!==true || privilege.rows[0]?.rolsuper!==false) throw Error("IDENTITY_WORKER_TARGET_REFUSED");
    const identity=new IdentityAssurance(pool,key,apiIrForStaging(()=>identityTargetAttested(process.env,(query)=>pool.query(query))),secret);
    if(mode==="cleanup") console.log(JSON.stringify(await identity.cleanupAbandoned()));
    else { const output=await identity.workOneBusiness(); console.log(JSON.stringify(output??{status:"IDLE"})); }
  } finally { await pool.end(); }
}
main().catch((e)=>{console.error("[identity-worker] refused",safePgCode(e));process.exitCode=1;});
