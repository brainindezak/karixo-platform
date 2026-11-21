export function pilotEnvironment(env: Readonly<Record<string, string | undefined>>): boolean {
  return env.KARIXO_IDENTITY_PILOT === "isolated-staging" && env.CONTEXT === "deploy-preview" &&
    env.KARIXO_GERDOO !== "true" && env.VERCEL_ENV !== "production" && env.NEXT_PUBLIC_USE_MOCK_API !== "true" &&
    env.E2E_ALLOW_TEST_AUTH !== "true" && env.ALLOW_TEST_AUTH !== "true";
}
export function pilotUser(env: Readonly<Record<string, string | undefined>>, id: string, role: string): boolean {
  return pilotEnvironment(env) && (role === "client" || role === "specialist") &&
    (env.IDENTITY_STAGING_USER_IDS ?? "").split(",").some((user) => user.trim() === id);
}
export function pilotFingerprintKey(env: Readonly<Record<string, string | undefined>>): Buffer | null {
  const v = env.IDENTITY_HMAC_KEY;
  if (!v || !/^[a-f0-9]{64}$/i.test(v)) return null;
  return Buffer.from(v, "hex");
}

export function pilotReviewer(env: Readonly<Record<string, string | undefined>>, id: string, role: string): boolean {
  return pilotEnvironment(env) && ["admin", "super_admin", "moderator"].includes(role) &&
    (env.IDENTITY_STAGING_REVIEWER_IDS ?? "").split(",").some((user) => user.trim() === id);
}
