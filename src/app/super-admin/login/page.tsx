import { StaffLoginScreen } from "@/components/auth/StaffLoginScreen";

// ─── ORGANIZATIONAL LOGIN ENTRY: //super-admin/login ─────────────────────────────────
// Every staff audience has its own address. The matching API enforcement lives
// in `@/core/auth/entries` + the OTP / WebAuthn verify routes: an account may
// only obtain a session through an entry that lists its role.
export default function LoginPage() {
  return <StaffLoginScreen entryKey="super-admin" />;
}
