import {
  pgTable,
  pgEnum,
  uuid,
  varchar,
  text,
  integer,
  decimal,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

// ─── ENUMS ──────────────────────────────────────────────────────────────────

export const userRoleEnum = pgEnum("user_role", [
  "guest",
  "client",
  "specialist",
  "moderator",
  "support_agent",
  "financial_manager",
  "admin",
  "super_admin",
]);

export const verificationStatusEnum = pgEnum("verification_status", [
  "pending",
  "approved",
  "rejected",
]);

export const requestStatusEnum = pgEnum("request_status", [
  "created",
  "waiting_for_offers",
  "offers_received",
  "specialist_selected",
  "waiting_payment",
  "payment_confirmed",
  "contact_unlocked",
  "service_started",
  "service_completed",
  "customer_confirmed",
  "waiting_settlement",
  "settled",
  "disputed",
  "cancelled",
]);

export const offerStatusEnum = pgEnum("offer_status", [
  "pending",
  "accepted",
  "rejected",
  "withdrawn",
  "expired",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "created",
  "payment_pending",
  "paid",
  "held_in_escrow",
  "service_completed",
  "release_requested",
  "settled",
  "refunded",
  "disputed",
  "cancelled",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "online_gateway",
  "cash",
  "manual_settlement",
]);

export const disputeStatusEnum = pgEnum("dispute_status", [
  "opened",
  "under_review",
  "waiting_evidence",
  "decision_made",
  "closed",
]);

export const ticketStatusEnum = pgEnum("ticket_status", [
  "open",
  "in_progress",
  "waiting_user",
  "resolved",
  "closed",
]);

export const settlementStatusEnum = pgEnum("settlement_status", [
  "pending",
  "processing",
  "completed",
  "failed",
]);

export const refundStatusEnum = pgEnum("refund_status", [
  "requested",
  "under_review",
  "approved",
  "rejected",
  "completed",
]);

export const notificationTypeEnum = pgEnum("notification_type", [
  "info",
  "success",
  "warning",
  "error",
  "chat",
  "payment",
  "verification",
  "request",
  "offer",
  "system",
]);

// ─── USERS TABLE ────────────────────────────────────────────────────────────

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    phone: varchar("phone", { length: 15 }).notNull().unique(),
    email: varchar("email", { length: 255 }),
    passwordHash: varchar("password_hash", { length: 255 }),
    firstName: varchar("first_name", { length: 100 }),
    lastName: varchar("last_name", { length: 100 }),
    avatarUrl: text("avatar_url"),
    role: userRoleEnum("role").notNull().default("client"),
    isActive: boolean("is_active").notNull().default(true),
    isVerified: boolean("is_verified").notNull().default(false),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    otpCode: varchar("otp_code", { length: 10 }),
    otpExpiresAt: timestamp("otp_expires_at", { withTimezone: true }),
    refreshToken: text("refresh_token"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_users_phone").on(table.phone),
    index("idx_users_role").on(table.role),
    index("idx_users_created_at").on(table.createdAt),
  ]
);

// ─── CLIENT PROFILES ────────────────────────────────────────────────────────

export const clientProfiles = pgTable("client_profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  nationalCode: varchar("national_code", { length: 10 }),
  birthDate: timestamp("birth_date", { withTimezone: true }),
  provinceId: text("province_id").references(() => provinces.id),
  cityId: text("city_id").references(() => cities.id),
  address: text("address"),
  postalCode: varchar("postal_code", { length: 10 }),
  totalRequests: integer("total_requests").notNull().default(0),
  totalSpent: decimal("total_spent", { precision: 15, scale: 2 })
    .notNull()
    .default("0"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── SPECIALIST PROFILES ────────────────────────────────────────────────────

export const specialistProfiles = pgTable("specialist_profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  nationalCode: varchar("national_code", { length: 10 }),
  birthDate: timestamp("birth_date", { withTimezone: true }),
  provinceId: text("province_id").references(() => provinces.id),
  cityId: text("city_id").references(() => cities.id),
  address: text("address"),
  bio: text("bio"),
  experienceYears: integer("experience_years").notNull().default(0),
  skills: jsonb("skills").$type<string[]>().notNull().default([]),
  verificationStatus: verificationStatusEnum("verification_status")
    .notNull()
    .default("pending"),
  rating: decimal("rating", { precision: 3, scale: 2 }).notNull().default("0"),
  totalReviews: integer("total_reviews").notNull().default(0),
  completedJobs: integer("completed_jobs").notNull().default(0),
  cancelledJobs: integer("cancelled_jobs").notNull().default(0),
  responseTimeMinutes: integer("response_time_minutes"),
  isAvailable: boolean("is_available").notNull().default(true),
  commissionRate: decimal("commission_rate", { precision: 5, scale: 2 }),
  maxTravelDistance: integer("max_travel_distance"),
  // Professional pricing (Toman).
  minProjectPrice: decimal("min_project_price", { precision: 15, scale: 2 }),
  hourlyRate: decimal("hourly_rate", { precision: 15, scale: 2 }),
  // Working hours availability: e.g. { days: ["saturday", ...], start: "09:00", end: "18:00" }.
  workHours: jsonb("work_hours").$type<{
    days: string[];
    start: string;
    end: string;
  } | null>(),
  // Previous work history entries: { title, period, description }[].
  workHistory: jsonb("work_history")
    .$type<Array<{ title: string; period: string; description: string }>>()
    .notNull()
    .default([]),
  // Derived trust score (0-100), recomputed server-side on profile updates.
  trustScore: integer("trust_score").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── PROVINCES ─────────────────────────────────────────────────────────────

export const provinces = pgTable("provinces", {
  id: text("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── CITIES ─────────────────────────────────────────────────────────────────

export const cities = pgTable("cities", {
  id: text("id").primaryKey(),
  provinceId: text("province_id")
    .notNull()
    .references(() => provinces.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  slug: varchar("slug", { length: 100 }).notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── CATEGORIES ─────────────────────────────────────────────────────────────

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 200 }).notNull().unique(),
  description: text("description"),
  icon: varchar("icon", { length: 100 }),
  imageUrl: text("image_url"),
  parentId: text("parent_id").references((): any => categories.id),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  commissionRate: decimal("commission_rate", { precision: 5, scale: 2 }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── SERVICES ───────────────────────────────────────────────────────────────

export const services = pgTable("services", {
  id: text("id").primaryKey(),
  categoryId: text("category_id")
    .notNull()
    .references(() => categories.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 300 }).notNull(),
  slug: varchar("slug", { length: 300 }).notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  minPrice: decimal("min_price", { precision: 15, scale: 2 }),
  maxPrice: decimal("max_price", { precision: 15, scale: 2 }),
  attributes: jsonb("attributes").$type<Record<string, any>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── SPECIALIST SERVICES (many-to-many) ─────────────────────────────────────

export const specialistServices = pgTable(
  "specialist_services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    specialistId: text("specialist_id")
      .notNull()
      .references(() => specialistProfiles.id, { onDelete: "cascade" }),
    serviceId: text("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    price: decimal("price", { precision: 15, scale: 2 }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_specialist_service_unique").on(
      table.specialistId,
      table.serviceId
    ),
  ]
);

// ─── REQUESTS ───────────────────────────────────────────────────────────────

export const requests = pgTable("requests", {
  id: text("id").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => clientProfiles.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  categoryId: text("category_id")
    .notNull()
    .references(() => categories.id),
  serviceId: text("service_id").references(() => services.id),
  title: varchar("title", { length: 500 }).notNull(),
  description: text("description").notNull(),
  provinceId: text("province_id").references(() => provinces.id),
  cityId: text("city_id").references(() => cities.id),
  address: text("address"),
  budgetMin: decimal("budget_min", { precision: 15, scale: 2 }),
  budgetMax: decimal("budget_max", { precision: 15, scale: 2 }),
  preferredDate: timestamp("preferred_date", { withTimezone: true }),
  status: requestStatusEnum("status").notNull().default("created"),
  selectedSpecialistId: text("selected_specialist_id").references(
    () => specialistProfiles.id
  ),
  selectedOfferId: text("selected_offer_id"),
  attachments: jsonb("attachments").$type<string[]>().notNull().default([]),
  isUrgent: boolean("is_urgent").notNull().default(false),
  offerCount: integer("offer_count").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  },
  (table) => [
    index("idx_requests_user_id").on(table.userId),
    index("idx_requests_status").on(table.status),
    index("idx_requests_created_at").on(table.createdAt),
  ]
);

// ─── OFFERS ─────────────────────────────────────────────────────────────────

export const offers = pgTable("offers", {
  id: text("id").primaryKey(),
  requestId: text("request_id")
    .notNull()
    .references(() => requests.id, { onDelete: "cascade" }),
  specialistId: text("specialist_id")
    .notNull()
    .references(() => specialistProfiles.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  price: decimal("price", { precision: 15, scale: 2 }).notNull(),
  estimatedDays: integer("estimated_days"),
  description: text("description"),
  attachments: jsonb("attachments").$type<string[]>().notNull().default([]),
  status: offerStatusEnum("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  },
  (table) => [
    // DB-level duplicate-offer prevention: one active (pending/accepted)
    // offer per specialist per request. Application-level checks remain,
    // but concurrent submissions cannot bypass this constraint.
    uniqueIndex("idx_offers_one_active_per_specialist")
      .on(table.requestId, table.specialistId)
      .where(sql`${table.status} in ('pending', 'accepted')`),
    index("idx_offers_request_id").on(table.requestId),
    index("idx_offers_specialist_id").on(table.specialistId),
  ]
);

// ─── CONVERSATIONS ──────────────────────────────────────────────────────────

export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id").references(() => requests.id, {
      onDelete: "set null",
    }),
    // The two participants, resolved from the request lifecycle:
    // customer = request owner (users.id), specialist = selected
    // specialist profile (specialist_profiles.id).
    customerId: text("customer_id").references(() => users.id),
    specialistId: text("specialist_id").references(() => specialistProfiles.id),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    participantIds: jsonb("participant_ids")
      .$type<string[]>()
      .notNull()
      .default([]),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    lastMessagePreview: text("last_message_preview"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // One conversation per request (unique request conversation).
    uniqueIndex("idx_conversations_request_id_unique").on(table.requestId),
    index("idx_conversations_customer_id").on(table.customerId),
    index("idx_conversations_specialist_id").on(table.specialistId),
  ]
);

// ─── MESSAGES ───────────────────────────────────────────────────────────────

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: text("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content"),
    messageType: varchar("message_type", { length: 50 }).notNull().default("text"),
    attachmentUrl: text("attachment_url"),
    attachmentType: varchar("attachment_type", { length: 50 }),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_messages_conversation_id").on(table.conversationId),
    index("idx_messages_sender_id").on(table.senderId),
    index("idx_messages_created_at").on(table.createdAt),
  ]
);

// ─── PAYMENTS ───────────────────────────────────────────────────────────────
// Payment records: one per request payment attempt. The payable amount is
// server-derived from the accepted offer at creation time and never accepted
// from the client. `gatewayRef` is the idempotency boundary — confirmation
// is guarded by a unique constraint so repeated/parallel confirms can never
// create duplicate financial effects.

export const payments = pgTable(
  "payments",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id")
      .notNull()
      .references(() => requests.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    commissionAmount: decimal("commission_amount", {
      precision: 15,
      scale: 2,
    }).notNull().default("0"),
    settlementAmount: decimal("settlement_amount", {
      precision: 15,
      scale: 2,
    }).notNull().default("0"),
    status: paymentStatusEnum("status").notNull().default("created"),
    gatewayRef: varchar("gateway_ref", { length: 255 }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_payments_request_id").on(table.requestId),
    index("idx_payments_user_id").on(table.userId),
    // Idempotency boundary: one gateway confirmation per payment. The unique
    // constraint makes repeated/parallel confirmations harmless at the DB
    // level (a second confirm cannot create a second financial effect).
    uniqueIndex("idx_payments_gateway_ref_unique").on(table.gatewayRef),
  ]
);

// ─── TRANSACTIONS ───────────────────────────────────────────────────────────

export const transactions = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  requestId: text("request_id").references(() => requests.id),
  offerId: text("offer_id").references(() => offers.id),
  paymentId: text("payment_id"),
  amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
  commissionAmount: decimal("commission_amount", {
    precision: 15,
    scale: 2,
  }).notNull().default("0"),
  settlementAmount: decimal("settlement_amount", {
    precision: 15,
    scale: 2,
  }).notNull().default("0"),
  type: varchar("type", { length: 50 }).notNull(), // payment, settlement, refund, commission
  method: paymentMethodEnum("method").notNull().default("online_gateway"),
  status: paymentStatusEnum("status").notNull().default("created"),
  gatewayRef: varchar("gateway_ref", { length: 255 }),
  gatewayToken: varchar("gateway_token", { length: 500 }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
  description: text("description"),
  metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── ESCROW ─────────────────────────────────────────────────────────────────

export const escrows = pgTable(
  "escrows",
  {
  id: uuid("id").primaryKey().defaultRandom(),
  transactionId: uuid("transaction_id")
    .notNull()
    .unique()
    .references(() => transactions.id, { onDelete: "cascade" }),
  requestId: text("request_id")
    .notNull()
    .references(() => requests.id),
  clientId: text("client_id")
    .notNull()
    .references(() => clientProfiles.id),
  specialistId: text("specialist_id")
    .notNull()
    .references(() => specialistProfiles.id),
  amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
  commissionRate: decimal("commission_rate", {
    precision: 5,
    scale: 2,
  }).notNull(),
  commissionAmount: decimal("commission_amount", {
    precision: 15,
    scale: 2,
  }).notNull(),
  settlementAmount: decimal("settlement_amount", {
    precision: 15,
    scale: 2,
  }).notNull(),
  status: paymentStatusEnum("status").notNull().default("held_in_escrow"),
  releaseRequestedAt: timestamp("release_requested_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  },
  (table) => [
    index("idx_escrows_request_id").on(table.requestId),
    index("idx_escrows_specialist_id").on(table.specialistId),
  ]
);

// ─── WALLETS (BALANCES) ─────────────────────────────────────────────────────
// Per-user balance ledger. `available_balance` is spendable; `locked_balance`
// is the sum held in escrow. Balances are only ever mutated server-side inside
// a DB transaction paired with a ledger row — never from the client.

export const wallets = pgTable("wallets", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  availableBalance: decimal("available_balance", {
    precision: 15,
    scale: 2,
  }).notNull().default("0"),
  lockedBalance: decimal("locked_balance", {
    precision: 15,
    scale: 2,
  }).notNull().default("0"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── REFUNDS ────────────────────────────────────────────────────────────────
// Real, database-backed refund requests (M14 hardening). Every refund is a
// persisted record with a server-driven lifecycle:
//   requested → under_review → approved → completed
//   requested → under_review → rejected
// The amount is derived server-side from the paid payment — never from the
// client. One active refund per request is enforced by a partial unique
// index (a rejected/completed refund frees the slot for a new request).

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: text("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    paymentId: text("payment_id").references(() => payments.id, {
      onDelete: "set null",
    }),
    customerId: text("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
    reason: varchar("reason", { length: 200 }).notNull(),
    description: text("description"),
    status: refundStatusEnum("status").notNull().default("requested"),
    reviewedBy: text("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewNote: text("review_note"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_refunds_one_active_per_request")
      .on(table.requestId)
      .where(sql`${table.status} in ('requested', 'under_review', 'approved')`),
    index("idx_refunds_request_id").on(table.requestId),
    index("idx_refunds_customer_id").on(table.customerId),
    index("idx_refunds_status").on(table.status),
  ]
);

// ─── SETTLEMENTS ────────────────────────────────────────────────────────────

export const settlements = pgTable("settlements", {
  id: uuid("id").primaryKey().defaultRandom(),
  specialistId: text("specialist_id")
    .notNull()
    .references(() => specialistProfiles.id),
  transactionId: uuid("transaction_id")
    .notNull()
    .references(() => transactions.id),
  amount: decimal("amount", { precision: 15, scale: 2 }).notNull(),
  status: settlementStatusEnum("status").notNull().default("pending"),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  bankInfo: jsonb("bank_info").$type<Record<string, any>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── SPECIALIST PORTFOLIO ───────────────────────────────────────────────────
// Professional portfolio items (images + description + category + date).
// Created by the specialist through the profile management API.

export const specialistPortfolio = pgTable(
  "specialist_portfolio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    specialistId: text("specialist_id")
      .notNull()
      .references(() => specialistProfiles.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    categoryId: text("category_id").references(() => categories.id),
    imageUrl: text("image_url"),
    projectDate: timestamp("project_date", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_portfolio_specialist_id").on(table.specialistId),
  ]
);

// ─── SPECIALIST BANK CARDS ──────────────────────────────────────────────────
// Withdrawal destination cards. Only the masked PAN + a SHA-256 hash of the
// full PAN are stored (the raw PAN is never persisted, mirroring the session
// token-hash pattern). Cards are verified through the bank service (mock
// provider today; real bank lookup later) before they become withdrawal
// destinations.

export const specialistBankCards = pgTable(
  "specialist_bank_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    specialistId: text("specialist_id")
      .notNull()
      .references(() => specialistProfiles.id, { onDelete: "cascade" }),
    bankName: varchar("bank_name", { length: 100 }).notNull(),
    cardHolderName: varchar("card_holder_name", { length: 150 }).notNull(),
    maskedPan: varchar("masked_pan", { length: 20 }).notNull(),
    panHash: varchar("pan_hash", { length: 64 }).notNull(),
    iban: varchar("iban", { length: 34 }).notNull(),
    verificationStatus: verificationStatusEnum("verification_status")
      .notNull()
      .default("pending"),
    isDefault: boolean("is_default").notNull().default(false),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_bank_cards_specialist_pan_unique").on(
      table.specialistId,
      table.panHash
    ),
    index("idx_bank_cards_specialist_id").on(table.specialistId),
  ]
);

// ─── FAVORITES (stability pass) ────────────────────────────────────────────
// Database-backed specialist favorites. Replaces the former in-memory mock
// store: persisted across restarts, ownership-scoped to the session user,
// and unique per (user, specialist).

export const favorites = pgTable(
  "favorites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    specialistId: text("specialist_id")
      .notNull()
      .references(() => specialistProfiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_favorites_user_specialist_unique").on(
      table.userId,
      table.specialistId
    ),
    index("idx_favorites_user_id").on(table.userId),
  ]
);

// ─── CUSTOMER PAYMENT METHODS (M14.1) ──────────────────────────────────────
// Database-backed saved cards for customers. Only the masked PAN + a
// SHA-256 hash are stored — the raw PAN is never persisted (same pattern as
// specialist bank cards / session tokens). Verification is checksum-based
// (Luhn) until a real payment gateway is connected.

export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bankName: varchar("bank_name", { length: 100 }).notNull(),
    cardHolderName: varchar("card_holder_name", { length: 150 }).notNull(),
    maskedPan: varchar("masked_pan", { length: 20 }).notNull(),
    panHash: varchar("pan_hash", { length: 64 }).notNull(),
    verificationStatus: verificationStatusEnum("verification_status")
      .notNull()
      .default("approved"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_payment_methods_user_pan_unique").on(
      table.userId,
      table.panHash
    ),
    index("idx_payment_methods_user_id").on(table.userId),
  ]
);

// ─── USER BLOCKS (CHAT SAFETY) ──────────────────────────────────────────────
// One-directional block: blockerId can no longer receive messages from
// blockedId (and vice versa, the block applies to the pair). Chat send is
// rejected while a block exists in either direction.

export const userBlocks = pgTable(
  "user_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id").references(
      () => conversations.id,
      { onDelete: "cascade" }
    ),
    reason: varchar("reason", { length: 200 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_user_blocks_pair_unique").on(
      table.blockerId,
      table.blockedId
    ),
    index("idx_user_blocks_blocked_id").on(table.blockedId),
  ]
);

// ─── REVIEWS ────────────────────────────────────────────────────────────────

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: text("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => users.id),
    specialistId: text("specialist_id")
      .notNull()
      .references(() => specialistProfiles.id),
    rating: integer("rating").notNull(), // 1-5
    comment: text("comment"),
    isReported: boolean("is_reported").notNull().default(false),
    reportReason: text("report_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_review_request_specialist_unique").on(
      table.requestId,
      table.specialistId
    ),
  ]
);

// ─── VERIFICATION DOCUMENTS ─────────────────────────────────────────────────

export const verificationDocuments = pgTable("verification_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  specialistId: text("specialist_id")
    .notNull()
    .references(() => specialistProfiles.id, { onDelete: "cascade" }),
  documentType: varchar("document_type", { length: 50 }).notNull(), // national_card, license, certificate, selfie
  fileUrl: text("file_url").notNull(),
  status: verificationStatusEnum("status").notNull().default("pending"),
  reviewedBy: text("reviewed_by").references(() => users.id),
  reviewNote: text("review_note"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── TICKETS ────────────────────────────────────────────────────────────────

export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  assignedTo: text("assigned_to").references(() => users.id),
  subject: varchar("subject", { length: 500 }).notNull(),
  description: text("description"),
  status: ticketStatusEnum("status").notNull().default("open"),
  priority: varchar("priority", { length: 20 }).notNull().default("normal"), // low, normal, high, urgent
  category: varchar("category", { length: 50 }), // dispute, technical, financial, verification, other
  relatedRequestId: text("related_request_id").references(() => requests.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── TICKET MESSAGES ────────────────────────────────────────────────────────

export const ticketMessages = pgTable("ticket_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  ticketId: uuid("ticket_id")
    .notNull()
    .references(() => tickets.id, { onDelete: "cascade" }),
  senderId: text("sender_id")
    .notNull()
    .references(() => users.id),
  content: text("content").notNull(),
  attachments: jsonb("attachments").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── DISPUTES ───────────────────────────────────────────────────────────────

export const disputes = pgTable("disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  requestId: text("request_id")
    .notNull()
    .references(() => requests.id),
  transactionId: uuid("transaction_id").references(() => transactions.id),
  filedById: text("filed_by_id")
    .notNull()
    .references(() => users.id),
  filedByRole: varchar("filed_by_role", { length: 20 }).notNull(), // client, specialist
  reason: varchar("reason", { length: 200 }).notNull(),
  description: text("description"),
  evidence: jsonb("evidence").$type<string[]>().notNull().default([]),
  status: disputeStatusEnum("status").notNull().default("opened"),
  decision: text("decision"),
  decidedBy: text("decided_by").references(() => users.id),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  resolution: varchar("resolution", { length: 50 }), // release_payment, refund_client, penalize_specialist, close
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── NOTIFICATIONS ──────────────────────────────────────────────────────────

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull().default("info"),
    title: varchar("title", { length: 500 }).notNull(),
    body: text("body"),
    link: text("link"),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_notifications_user_id").on(table.userId),
    index("idx_notifications_created_at").on(table.createdAt),
    index("idx_notifications_is_read").on(table.isRead),
  ]
);

// ─── USER ACTIVITY LOGS ────────────────────────────────────────────────────
// Append-only audit trail of important user actions (foundation for activity
// feeds and admin audit). Written by the activity service on key events.

export const userActivityLogs = pgTable(
  "user_activity_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    action: varchar("action", { length: 200 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: text("entity_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_activity_user_id").on(table.userId),
    index("idx_activity_created_at").on(table.createdAt),
    index("idx_activity_entity").on(table.entityType, table.entityId),
  ]
);

// ─── AUTH SESSIONS ─────────────────────────────────────────────────────────
// Server-side session store. Only a SHA-256 hash of the session token is
// persisted — raw tokens are never stored. Sessions have an expiry, support
// revocation (logout / forced logout), rotation and last-used tracking.

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ipAddress: varchar("ip_address", { length: 50 }),
    userAgent: text("user_agent"),
  },
  (table) => [
    uniqueIndex("idx_sessions_token_hash_unique").on(table.tokenHash),
    index("idx_sessions_user_id").on(table.userId),
    index("idx_sessions_expires_at").on(table.expiresAt),
  ]
);

// ─── SYSTEM SETTINGS ────────────────────────────────────────────────────────

export const systemSettings = pgTable("system_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: jsonb("value").notNull(),
  description: text("description"),
  category: varchar("category", { length: 50 }).notNull().default("general"),
  // general, business, financial, content, verification
  updatedBy: text("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── FEATURE FLAGS ──────────────────────────────────────────────────────────

export const featureFlags = pgTable("feature_flags", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  enabled: boolean("enabled").notNull().default(false),
  description: text("description"),
  rolloutPercent: integer("rollout_percent").notNull().default(100),
  targetRoles: jsonb("target_roles").$type<string[]>().default([]),
  updatedBy: text("updated_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── AUDIT LOGS ─────────────────────────────────────────────────────────────

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: varchar("action", { length: 200 }).notNull(),
  entityType: varchar("entity_type", { length: 50 }).notNull(),
  entityId: uuid("entity_id"),
  oldValue: jsonb("old_value"),
  newValue: jsonb("new_value"),
  ipAddress: varchar("ip_address", { length: 50 }),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── RELATIONS ──────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ one, many }) => ({
  clientProfile: one(clientProfiles, {
    fields: [users.id],
    references: [clientProfiles.userId],
  }),
  specialistProfile: one(specialistProfiles, {
    fields: [users.id],
    references: [specialistProfiles.userId],
  }),
  notifications: many(notifications),
  tickets: many(tickets),
  messages: many(messages),
  transactions: many(transactions),
  reviews: many(reviews),
  auditLogs: many(auditLogs),
}));

export const clientProfilesRelations = relations(
  clientProfiles,
  ({ one, many }) => ({
    user: one(users, {
      fields: [clientProfiles.userId],
      references: [users.id],
    }),
    province: one(provinces, {
      fields: [clientProfiles.provinceId],
      references: [provinces.id],
    }),
    city: one(cities, {
      fields: [clientProfiles.cityId],
      references: [cities.id],
    }),
    requests: many(requests),
  })
);

export const specialistProfilesRelations = relations(
  specialistProfiles,
  ({ one, many }) => ({
    user: one(users, {
      fields: [specialistProfiles.userId],
      references: [users.id],
    }),
    province: one(provinces, {
      fields: [specialistProfiles.provinceId],
      references: [provinces.id],
    }),
    city: one(cities, {
      fields: [specialistProfiles.cityId],
      references: [cities.id],
    }),
    services: many(specialistServices),
    offers: many(offers),
    reviews: many(reviews),
    verificationDocuments: many(verificationDocuments),
    settlements: many(settlements),
    portfolio: many(specialistPortfolio),
    bankCards: many(specialistBankCards),
  })
);

export const specialistPortfolioRelations = relations(
  specialistPortfolio,
  ({ one }) => ({
    specialist: one(specialistProfiles, {
      fields: [specialistPortfolio.specialistId],
      references: [specialistProfiles.id],
    }),
    category: one(categories, {
      fields: [specialistPortfolio.categoryId],
      references: [categories.id],
    }),
  })
);

export const specialistBankCardsRelations = relations(
  specialistBankCards,
  ({ one }) => ({
    specialist: one(specialistProfiles, {
      fields: [specialistBankCards.specialistId],
      references: [specialistProfiles.id],
    }),
  })
);

export const userBlocksRelations = relations(userBlocks, ({ one }) => ({
  blocker: one(users, {
    fields: [userBlocks.blockerId],
    references: [users.id],
  }),
  blocked: one(users, {
    fields: [userBlocks.blockedId],
    references: [users.id],
  }),
  conversation: one(conversations, {
    fields: [userBlocks.conversationId],
    references: [conversations.id],
  }),
}));

export const provincesRelations = relations(provinces, ({ many }) => ({
  cities: many(cities),
  clientProfiles: many(clientProfiles),
  specialistProfiles: many(specialistProfiles),
}));

export const citiesRelations = relations(cities, ({ one }) => ({
  province: one(provinces, {
    fields: [cities.provinceId],
    references: [provinces.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  parent: one(categories, {
    fields: [categories.parentId],
    references: [categories.id],
  }),
  children: many(categories),
  services: many(services),
  requests: many(requests),
}));

export const servicesRelations = relations(services, ({ one, many }) => ({
  category: one(categories, {
    fields: [services.categoryId],
    references: [categories.id],
  }),
  specialists: many(specialistServices),
  requests: many(requests),
}));

export const specialistServicesRelations = relations(
  specialistServices,
  ({ one }) => ({
    specialist: one(specialistProfiles, {
      fields: [specialistServices.specialistId],
      references: [specialistProfiles.id],
    }),
    service: one(services, {
      fields: [specialistServices.serviceId],
      references: [services.id],
    }),
  })
);

export const requestsRelations = relations(requests, ({ one, many }) => ({
  client: one(clientProfiles, {
    fields: [requests.clientId],
    references: [clientProfiles.id],
  }),
  user: one(users, {
    fields: [requests.userId],
    references: [users.id],
  }),
  category: one(categories, {
    fields: [requests.categoryId],
    references: [categories.id],
  }),
  service: one(services, {
    fields: [requests.serviceId],
    references: [services.id],
  }),
  province: one(provinces, {
    fields: [requests.provinceId],
    references: [provinces.id],
  }),
  city: one(cities, {
    fields: [requests.cityId],
    references: [cities.id],
  }),
  selectedSpecialist: one(specialistProfiles, {
    fields: [requests.selectedSpecialistId],
    references: [specialistProfiles.id],
  }),
  offers: many(offers),
  reviews: many(reviews),
  transactions: many(transactions),
  disputes: many(disputes),
}));

export const offersRelations = relations(offers, ({ one }) => ({
  request: one(requests, {
    fields: [offers.requestId],
    references: [requests.id],
  }),
  specialist: one(specialistProfiles, {
    fields: [offers.specialistId],
    references: [specialistProfiles.id],
  }),
  user: one(users, {
    fields: [offers.userId],
    references: [users.id],
  }),
}));

export const conversationsRelations = relations(conversations, ({ many }) => ({
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  sender: one(users, {
    fields: [messages.senderId],
    references: [users.id],
  }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  user: one(users, {
    fields: [transactions.userId],
    references: [users.id],
  }),
  request: one(requests, {
    fields: [transactions.requestId],
    references: [requests.id],
  }),
  offer: one(offers, {
    fields: [transactions.offerId],
    references: [offers.id],
  }),
  escrow: one(escrows, {
    fields: [transactions.id],
    references: [escrows.transactionId],
  }),
}));

export const escrowsRelations = relations(escrows, ({ one }) => ({
  transaction: one(transactions, {
    fields: [escrows.transactionId],
    references: [transactions.id],
  }),
  request: one(requests, {
    fields: [escrows.requestId],
    references: [requests.id],
  }),
  client: one(clientProfiles, {
    fields: [escrows.clientId],
    references: [clientProfiles.id],
  }),
  specialist: one(specialistProfiles, {
    fields: [escrows.specialistId],
    references: [specialistProfiles.id],
  }),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  request: one(requests, {
    fields: [reviews.requestId],
    references: [requests.id],
  }),
  reviewer: one(users, {
    fields: [reviews.reviewerId],
    references: [users.id],
  }),
  specialist: one(specialistProfiles, {
    fields: [reviews.specialistId],
    references: [specialistProfiles.id],
  }),
}));

export const disputesRelations = relations(disputes, ({ one }) => ({
  request: one(requests, {
    fields: [disputes.requestId],
    references: [requests.id],
  }),
  transaction: one(transactions, {
    fields: [disputes.transactionId],
    references: [transactions.id],
  }),
  filedBy: one(users, {
    fields: [disputes.filedById],
    references: [users.id],
  }),
  decidedByUser: one(users, {
    fields: [disputes.decidedBy],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
}));

export const refundsRelations = relations(refunds, ({ one }) => ({
  request: one(requests, {
    fields: [refunds.requestId],
    references: [requests.id],
  }),
  payment: one(payments, {
    fields: [refunds.paymentId],
    references: [payments.id],
  }),
  customer: one(users, {
    fields: [refunds.customerId],
    references: [users.id],
  }),
  reviewer: one(users, {
    fields: [refunds.reviewedBy],
    references: [users.id],
  }),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  user: one(users, {
    fields: [tickets.userId],
    references: [users.id],
  }),
  assignedToUser: one(users, {
    fields: [tickets.assignedTo],
    references: [users.id],
  }),
  messages: many(ticketMessages),
}));

export const ticketMessagesRelations = relations(ticketMessages, ({ one }) => ({
  ticket: one(tickets, {
    fields: [ticketMessages.ticketId],
    references: [tickets.id],
  }),
  sender: one(users, {
    fields: [ticketMessages.senderId],
    references: [users.id],
  }),
}));

// ─── DYNAMIC RBAC (ENTERPRISE) ──────────────────────────────────────────────
// Roles and permissions are database-driven, never hardcoded in UI code.

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 50 }).notNull().unique(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  isSystem: boolean("is_system").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sourceRoleId: uuid("source_role_id"), // used when duplicated from another role
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const permissions = pgTable("permissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 120 }).notNull().unique(),
  name: varchar("name", { length: 150 }).notNull(),
  module: varchar("module", { length: 50 }).notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_role_permission_unique").on(table.roleId, table.permissionId),
  ]
);

// ─── USER ROLES (APP-FACING RBAC) ───────────────────────────────────────────
// Maps platform users (users table) to roles (roles table). The users.role
// enum remains the primary role for the marketplace flows; this table is the
// enterprise RBAC layer used for permission evaluation and audit.

export const userRoles = pgTable(
  "user_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_user_roles_user_role_unique").on(table.userId, table.roleId),
    index("idx_user_roles_user_id").on(table.userId),
    index("idx_user_roles_role_id").on(table.roleId),
  ]
);

// ─── INTERNAL SYSTEM USERS (STAFF) ─────────────────────────────────────────

export const systemUsers = pgTable("system_users", {
  id: uuid("id").primaryKey().defaultRandom(),
  phone: varchar("phone", { length: 15 }).notNull().unique(),
  email: varchar("email", { length: 255 }),
  firstName: varchar("first_name", { length: 100 }).notNull(),
  lastName: varchar("last_name", { length: 100 }).notNull(),
  passwordHash: varchar("password_hash", { length: 255 }),
  roleId: uuid("role_id")
    .notNull()
    .references(() => roles.id),
  isActive: boolean("is_active").notNull().default(true),
  mustResetPassword: boolean("must_reset_password").notNull().default(false),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  lastLoginIp: varchar("last_login_ip", { length: 50 }),
  forcedLogoutAt: timestamp("forced_logout_at", { withTimezone: true }),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspendedReason: text("suspended_reason"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── ADMIN ACTIVITY LOG ─────────────────────────────────────────────────────

export const adminActivityLogs = pgTable("admin_activity_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Actor id — the platform user performing the action. Text so it can
  // reference the app users table (usr_admin_1 etc.).
  systemUserId: text("system_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  userName: varchar("user_name", { length: 200 }).notNull(),
  roleName: varchar("role_name", { length: 100 }).notNull(),
  action: varchar("action", { length: 300 }).notNull(),
  module: varchar("module", { length: 50 }).notNull(),
  ipAddress: varchar("ip_address", { length: 50 }),
  userAgent: text("user_agent"),
  entityType: varchar("entity_type", { length: 50 }),
  entityId: text("entity_id"),
  browser: varchar("browser", { length: 60 }),
  os: varchar("os", { length: 60 }),
  result: varchar("result", { length: 20 }).notNull().default("success"),
  details: jsonb("details").$type<Record<string, unknown>>().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// ─── RELATIONS (RBAC & STAFF) ───────────────────────────────────────────────

export const rolesRelations = relations(roles, ({ many }) => ({
  permissions: many(rolePermissions),
  systemUsers: many(systemUsers),
}));

export const permissionsRelations = relations(permissions, ({ many }) => ({
  roles: many(rolePermissions),
}));

export const rolePermissionsRelations = relations(rolePermissions, ({ one }) => ({
  role: one(roles, {
    fields: [rolePermissions.roleId],
    references: [roles.id],
  }),
  permission: one(permissions, {
    fields: [rolePermissions.permissionId],
    references: [permissions.id],
  }),
}));

export const systemUsersRelations = relations(systemUsers, ({ one, many }) => ({
  role: one(roles, {
    fields: [systemUsers.roleId],
    references: [roles.id],
  }),
  activityLogs: many(adminActivityLogs),
}));

export const adminActivityLogsRelations = relations(
  adminActivityLogs,
  ({ one }) => ({
    systemUser: one(systemUsers, {
      fields: [adminActivityLogs.systemUserId],
      references: [systemUsers.id],
    }),
  })
);

// ─── STAFF INTERNAL NOTIFICATIONS ───────────────────────────────────────────
// Role-targeted notifications for internal staff (not platform users).

export const staffNotifications = pgTable("staff_notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  targetRoleKey: varchar("target_role_key", { length: 50 }).notNull(),
  targetUserId: uuid("target_user_id").references(() => systemUsers.id, {
    onDelete: "cascade",
  }),
  category: varchar("category", { length: 50 }).notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("info"),
  title: varchar("title", { length: 300 }).notNull(),
  body: text("body"),
  link: text("link"),
  isRead: boolean("is_read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const staffNotificationsRelations = relations(
  staffNotifications,
  ({ one }) => ({
    targetUser: one(systemUsers, {
      fields: [staffNotifications.targetUserId],
      references: [systemUsers.id],
    }),
  })
);
