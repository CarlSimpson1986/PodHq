import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MFA_CODE_REQUIRED } from "@/lib/step-up";

/**
 * Gate for sensitive actions (keys, refunds, account changes): refuses
 * unless an authenticator code was entered during this login. Only a login
 * that skipped the code via a trusted device ever fails this. Call after
 * getUser() has verified the session. The browser side (stepUpFetch) asks
 * for the code and retries.
 */
export async function requireMfaCode(supabase: SupabaseClient): Promise<NextResponse | null> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (data?.currentLevel === "aal2") return null;
  return NextResponse.json(
    { status: MFA_CODE_REQUIRED, message: "Enter your authenticator code to do this." },
    { status: 403 }
  );
}
