-- Create-only environment bootstrap for the first organizational super admin.
-- The operation is transaction-signed and performed by a SECURITY DEFINER
-- function so it remains usable when users/system_users are RLS-protected.
-- Existing usernames and every existing super_admin row (including inactive,
-- suspended, or deleted rows) are immutable conflicts; no adoption/upsert path.
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.karixo_auth_super_admin_bootstrap_create(
  p_user_id text,
  p_username text,
  p_phone text,
  p_first_name text,
  p_last_name text,
  p_password_hash text,
  p_xid bigint,
  p_nonce uuid,
  p_signature text
)
RETURNS TABLE(outcome text, created_user_id text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $function$
DECLARE
  payload text;
  super_admin_role_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_user_id !~ '^usr_sa_[A-Za-z0-9-]{20,64}$'
     OR p_username IS NULL OR p_username !~ '^[a-z0-9._:-]{3,32}$'
     OR p_phone IS NULL OR p_phone !~ '^[0-9]{8,15}$'
     OR p_first_name IS NULL OR length(p_first_name)>100
     OR p_last_name IS NULL OR length(p_last_name)>100
     OR p_password_hash IS NULL OR length(p_password_hash)>255
     OR p_password_hash !~ '^scrypt\$1\$[0-9]+\$[0-9]+\$[0-9]+\$[-A-Za-z0-9_+/=]+\$[-A-Za-z0-9_+/=]+$'
     OR p_xid IS NULL OR p_xid<>txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid super-admin bootstrap request' USING ERRCODE='22023';
  END IF;

  payload := 'karixo.auth.super-admin.bootstrap.create.v1|' || p_xid::text || '|' || p_nonce::text || '|' ||
    p_user_id || '|' || p_username || '|' || p_phone || '|' || p_first_name || '|' || p_last_name || '|' || p_password_hash;
  IF public.karixo_rls_verify_signature(payload,p_signature) IS DISTINCT FROM TRUE OR
     public.karixo_rls_consume_signed_proof(p_xid,p_nonce,p_signature) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'invalid super-admin bootstrap signature' USING ERRCODE='42501';
  END IF;

  -- Serializes bootstrap instances across processes. The unique username index
  -- remains the final guard against non-bootstrap writers.
  PERFORM pg_advisory_xact_lock(hashtext('karixo_super_admin_env_bootstrap'));

  IF EXISTS (SELECT 1 FROM public.users u WHERE u.username=p_username)
     OR EXISTS (SELECT 1 FROM public.users u WHERE u.role::text='super_admin') THEN
    RETURN QUERY SELECT 'conflict'::text, NULL::text;
    RETURN;
  END IF;

  SELECT r.id INTO super_admin_role_id FROM public.roles r WHERE r.key='super_admin' LIMIT 1;
  IF super_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'super-admin role is not seeded' USING ERRCODE='55000';
  END IF;

  BEGIN
    INSERT INTO public.users(id,phone,username,first_name,last_name,role,is_active,is_verified,must_change_password,created_at,updated_at)
    VALUES(p_user_id,p_phone,p_username,p_first_name,p_last_name,'super_admin',true,true,true,statement_timestamp(),statement_timestamp());

    INSERT INTO public.user_auth_credentials(user_id,password_hash,password_updated_at,failed_login_attempts,locked_until,updated_at)
    VALUES(p_user_id,p_password_hash,statement_timestamp(),0,NULL,statement_timestamp());

    INSERT INTO public.system_users(user_id,phone,first_name,last_name,role_id,is_active,must_reset_password,status,created_at,updated_at)
    VALUES(p_user_id,p_phone,p_first_name,p_last_name,super_admin_role_id,true,true,'active',statement_timestamp(),statement_timestamp());
  EXCEPTION WHEN unique_violation THEN
    -- A concurrent non-bootstrap writer may win the unique username/phone
    -- race after the checks above. The PL/pgSQL subtransaction rolls back all
    -- partial inserts before reporting the same immutable conflict.
    RETURN QUERY SELECT 'conflict'::text, NULL::text;
    RETURN;
  END;

  RETURN QUERY SELECT 'created'::text, p_user_id;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_auth_super_admin_bootstrap_create(text,text,text,text,text,text,bigint,uuid,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_auth_super_admin_bootstrap_create(text,text,text,text,text,text,bigint,uuid,text) TO karixo_runtime;--> statement-breakpoint

-- Close the pre-0111 signed RPC's upsert behavior as well. This keeps older
-- application instances during a rolling deploy from replacing an active or
-- pending authenticator seed. The old signature/payload stays compatible, but
-- a duplicate is now a non-mutating false result.
CREATE OR REPLACE FUNCTION public.karixo_auth_totp_store(p_user_id text,p_cipher text,p_xid bigint,p_nonce uuid,p_signature text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $function$
DECLARE payload text;
BEGIN
  IF p_user_id IS NULL OR p_cipher IS NULL OR length(p_cipher)>4096 OR p_xid IS NULL
     OR p_xid<>txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid totp enrollment' USING ERRCODE='42501';
  END IF;
  payload := 'karixo.auth.totp.store.v1|' || p_xid::text || '|' || p_nonce::text || '|' || p_user_id || '|' || p_cipher;
  IF public.karixo_rls_verify_signature(payload,p_signature) IS DISTINCT FROM TRUE OR
     public.karixo_rls_consume_signed_proof(p_xid,p_nonce,p_signature) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'invalid totp enrollment signature' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.users u WHERE u.id=p_user_id
      AND u.role::text IN ('moderator','support_agent','financial_manager','admin','super_admin')
      AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL
  ) THEN
    RAISE EXCEPTION 'active staff required' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.totp_secrets(user_id,secret_encrypted,enabled_at,last_verified_at,last_step_up_counter)
  VALUES(p_user_id,p_cipher,NULL,NULL,NULL)
  ON CONFLICT(user_id) DO NOTHING;
  RETURN FOUND;
END
$function$;--> statement-breakpoint

-- TOTP enrollment is also create-only. A second in-flight setup request cannot
-- replace a pending secret; an administrator must use the audited reset path.
CREATE OR REPLACE FUNCTION public.karixo_auth_totp_store_once(p_user_id text,p_cipher text,p_xid bigint,p_nonce uuid,p_signature text)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp
AS $function$
DECLARE
  payload text;
BEGIN
  IF p_user_id IS NULL OR p_cipher IS NULL OR length(p_cipher)>4096 OR p_xid IS NULL
     OR p_xid<>txid_current() OR p_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid one-time totp enrollment' USING ERRCODE='22023';
  END IF;
  payload := 'karixo.auth.totp.store.once.v1|' || p_xid::text || '|' || p_nonce::text || '|' || p_user_id || '|' || p_cipher;
  IF public.karixo_rls_verify_signature(payload,p_signature) IS DISTINCT FROM TRUE OR
     public.karixo_rls_consume_signed_proof(p_xid,p_nonce,p_signature) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'invalid one-time totp enrollment signature' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.users u WHERE u.id=p_user_id AND u.role::text IN ('moderator','support_agent','financial_manager','admin','super_admin')
      AND u.is_active AND u.deleted_at IS NULL AND u.suspended_at IS NULL) THEN
    RAISE EXCEPTION 'active staff required' USING ERRCODE='42501';
  END IF;

  INSERT INTO public.totp_secrets(user_id,secret_encrypted,enabled_at,last_verified_at,last_step_up_counter)
  VALUES(p_user_id,p_cipher,NULL,NULL,NULL)
  ON CONFLICT(user_id) DO NOTHING;
  RETURN FOUND;
END
$function$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.karixo_auth_totp_store_once(text,text,bigint,uuid,text) FROM PUBLIC,authenticated;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.karixo_auth_totp_store_once(text,text,bigint,uuid,text) TO karixo_runtime;
