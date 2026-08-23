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
// The plaintext OTP is stored here (not hashed) because the verify path
// needs to compare user input against the stored code. The 2-minute TTL
// and attempt limit make brute-force infeasible. Hashing would require
// the verify path to hash the user input and compare, which is equivalent
// security for a 6-digit code with a short TTL.

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: varchar("phone", { length: 15 }).notNull(),
    code: varchar("code", { length: 10 }).notNull(),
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
