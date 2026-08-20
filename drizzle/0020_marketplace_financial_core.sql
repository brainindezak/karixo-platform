-- Marketplace financial core: additive, data-preserving foundation.
DO $$ BEGIN CREATE TYPE fee_type AS ENUM ('percentage','fixed','combined'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE payment_mode AS ENUM ('full','milestone','post_completion'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE ledger_entry_type AS ENUM ('payment_created','payment_pending','payment_processing','payment_succeeded','payment_failed','refund_requested','refund_completed','settlement_requested','settlement_completed','adjustment','reversal','dispute_hold'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS fee_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version integer NOT NULL UNIQUE, currency varchar(3) NOT NULL,
 customer_rate_bps integer NOT NULL DEFAULT 0 CHECK (customer_rate_bps >= 0), specialist_rate_bps integer NOT NULL DEFAULT 0 CHECK (specialist_rate_bps >= 0),
 minimum_fee_minor bigint NOT NULL DEFAULT 0 CHECK (minimum_fee_minor >= 0), maximum_fee_minor bigint CHECK (maximum_fee_minor IS NULL OR maximum_fee_minor >= minimum_fee_minor), fee_type fee_type NOT NULL,
 category_scope text, service_scope text, effective_from timestamptz NOT NULL DEFAULT now(), effective_until timestamptz,
 created_by text REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), CHECK (effective_until IS NULL OR effective_until > effective_from)
);
CREATE TABLE IF NOT EXISTS service_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id text NOT NULL REFERENCES requests(id), offer_id text NOT NULL REFERENCES offers(id), customer_id text NOT NULL REFERENCES users(id), specialist_id text NOT NULL REFERENCES users(id),
 amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency varchar(3) NOT NULL, payment_mode payment_mode NOT NULL, fee_policy_version integer NOT NULL REFERENCES fee_policies(version),
 customer_fee_minor bigint NOT NULL CHECK (customer_fee_minor >= 0), specialist_fee_minor bigint NOT NULL CHECK (specialist_fee_minor >= 0), platform_fee_minor bigint NOT NULL CHECK (platform_fee_minor >= 0), total_payable_minor bigint NOT NULL CHECK (total_payable_minor > 0),
 policy_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(request_id, offer_id)
);
CREATE INDEX IF NOT EXISTS idx_service_orders_customer ON service_orders(customer_id); CREATE INDEX IF NOT EXISTS idx_service_orders_specialist ON service_orders(specialist_id);
CREATE TABLE IF NOT EXISTS payment_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id text NOT NULL REFERENCES payments(id), idempotency_key varchar(255) NOT NULL, provider varchar(80) NOT NULL, provider_transaction_id varchar(255), amount_minor bigint NOT NULL CHECK (amount_minor > 0), currency varchar(3) NOT NULL, status varchar(40) NOT NULL, error_code varchar(80), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(idempotency_key), UNIQUE(provider, provider_transaction_id)
);
CREATE TABLE IF NOT EXISTS transaction_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), transaction_id uuid NOT NULL REFERENCES transactions(id), service_order_id uuid REFERENCES service_orders(id), actor_id text NOT NULL REFERENCES users(id), entry_type ledger_entry_type NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor >= 0), currency varchar(3) NOT NULL, direction varchar(12) NOT NULL CHECK (direction IN ('in','out','memo')), reference varchar(255) NOT NULL, provider_reference varchar(255), status varchar(40) NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(transaction_id, reference)
);
CREATE INDEX IF NOT EXISTS idx_transaction_entries_order ON transaction_entries(service_order_id); CREATE INDEX IF NOT EXISTS idx_transaction_entries_provider ON transaction_entries(provider_reference);
CREATE TABLE IF NOT EXISTS financial_audit_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id text NOT NULL REFERENCES users(id), actor_role varchar(40) NOT NULL, action varchar(100) NOT NULL, entity_type varchar(80) NOT NULL, entity_id varchar(255) NOT NULL, before_state jsonb, after_state jsonb, amount_minor bigint, currency varchar(3), reason text, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_financial_audit_entity ON financial_audit_logs(entity_type, entity_id); CREATE INDEX IF NOT EXISTS idx_financial_audit_actor ON financial_audit_logs(actor_id, created_at);

-- Compatibility snapshot for the existing 10% specialist commission. New orders must reference a policy, never a code constant.
INSERT INTO fee_policies (version, currency, specialist_rate_bps, fee_type, effective_from) VALUES (1, 'IRR', 1000, 'percentage', now()) ON CONFLICT (version) DO NOTHING;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS service_order_id uuid REFERENCES service_orders(id);
CREATE INDEX IF NOT EXISTS idx_payments_service_order_id ON payments(service_order_id);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS currency varchar(3) NOT NULL DEFAULT 'IRR';

CREATE TABLE IF NOT EXISTS payment_webhook_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider varchar(80) NOT NULL, provider_event_id varchar(255) NOT NULL, payload_hash varchar(128) NOT NULL, status varchar(40) NOT NULL DEFAULT 'received', processed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider, provider_event_id)
);
CREATE INDEX IF NOT EXISTS idx_payment_webhook_hash ON payment_webhook_receipts(payload_hash);
