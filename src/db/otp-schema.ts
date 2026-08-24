import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  integer,
  timestamp,
  index,
} from "drizzle-orm/pg-core";

// ─── OTP CHALLENGES ────────────────────────────────────────────────────────
// Dedicated OTP storage, separated from the users table for:
//   1. Security isolation — OTP data never leaks through user queries
//   2. Attempt tracking — per-challenge brute-force protection
//   3. Exponential backoff — lockout escalation on repeated failures
//   4. Clean TTL — expired challenges are garbage-collected independently
//
// The OTP is stored as an HMAC-SHA256 digest (see otp-challenge-service):
// a database leak alone can never expose verifiable codes, and logs/queries
// on this table never contain the plaintext.

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: varchar("phone", { length: 15 }).notNull(),
    // HMAC-SHA256 hex digest of the code (64 chars) — NEVER the plaintext.
    code: varchar("code", { length: 128 }).notNull(),
    purpose: varchar("purpose", { length: 30 }).notNull().default("login"),
    // login | register | password_reset | phone_change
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
    // Composite for the verify query: find active challenge for phone
    index("idx_otp_challenges_phone_active").on(table.phone, table.expiresAt),
  ]
);
