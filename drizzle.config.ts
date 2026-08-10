import { defineConfig } from "drizzle-kit";

// ─── KARIXO DRIZZLE CONFIG (stability pass) ─────────────────────────────────
// Reads DATABASE_URL from the environment — no credentials live in the
// repository. See .env.example for how to build the URL:
//
//   cp .env.example .env.local   # then fill in YOUR credentials
//   export DATABASE_URL=...      # or use dotenv-cli / a shell export
//   npx drizzle-kit migrate
//
// Fails fast with a clear message when DATABASE_URL is missing (never
// silently falls back to a hardcoded database).

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    "DATABASE_URL is required — copy .env.example to .env.local and set your own credentials, then run: npx drizzle-kit migrate"
  );
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: {
    url: databaseUrl,
  },
});
