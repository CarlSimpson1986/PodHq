import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGymScope } from "@/lib/auth/gym-scope";

// "Trust this device for 30 days" (2026-12-18, migration 0125). Admin
// only. Skips the MFA code at login and nothing else: the session stays
// AAL1, and requireMfaCode still asks before sensitive actions.
export const TRUSTED_DEVICE_COOKIE = "podhq_trusted_device";
const TRUST_SECONDS = 60 * 60 * 24 * 30;

export const trustedDeviceCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: TRUST_SECONDS,
} as const;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Stores a new trusted device and returns its cookie token, or null if it couldn't be saved. */
export async function trustDevice(userId: string, factorId: string): Promise<string | null> {
  const token = randomBytes(32).toString("base64url");
  const admin = createAdminClient();
  const now = new Date();

  await admin.from("trusted_devices").delete().eq("user_id", userId).lt("expires_at", now.toISOString());
  const { error } = await admin.from("trusted_devices").insert({
    user_id: userId,
    factor_id: factorId,
    token_hash: hashToken(token),
    expires_at: new Date(now.getTime() + TRUST_SECONDS * 1000).toISOString(),
  });
  if (error) {
    console.error("[trusted-device] could not save", { userId, error: error.message });
    return null;
  }
  return token;
}

/**
 * Whether this browser may skip the code for this user. `supabase` is the
 * caller's session client, used to confirm the authenticator the trust was
 * granted with is still enrolled. Any failure means "not trusted".
 */
export async function isTrustedDevice(
  supabase: SupabaseClient,
  userId: string,
  token: string | undefined
): Promise<boolean> {
  if (!token) return false;
  try {
    const { data, error } = await createAdminClient()
      .from("trusted_devices")
      .select("factor_id")
      .eq("token_hash", hashToken(token))
      .eq("user_id", userId)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle<{ factor_id: string }>();
    if (error || !data) return false;

    const [{ data: factors }, scope] = await Promise.all([supabase.auth.mfa.listFactors(), getGymScope(userId)]);
    return scope?.role === "admin" && !!factors?.totp.some((f) => f.id === data.factor_id);
  } catch (err) {
    console.error("[trusted-device] check failed", { userId, error: err instanceof Error ? err.message : err });
    return false;
  }
}
