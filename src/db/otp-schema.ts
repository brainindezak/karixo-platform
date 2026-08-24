import {
  pgTable,
  uuid,
  varchar,
  integer,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

// ─── OTP CHALLENGES ────────────────────────────────────────────────────────
// Dedicated OTP storage, separated from the users table.
//
// The digest is HMAC-SHA256 (see otp-crypto.ts). Plaintext codes are never
// written here. `code` is a leftover nullable column from the pre-HMAC
// schema and is no longer written.

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: varchar("phone", { length: 15 }).notNull(),
    /** @deprecated leftover plaintext column — always null for new rows. */
    code: varchar("code", { length: 10 }),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    purpose: varchar("purpose", { length: 30 }).notNull().default("login"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_otp_challenges_phone").on(table.phone),
    index("idx_otp_challenges_expires_at").on(table.expiresAt),
    index("idx_otp_challenges_phone_active").on(table.phone, table.expiresAt),
  ]
);
