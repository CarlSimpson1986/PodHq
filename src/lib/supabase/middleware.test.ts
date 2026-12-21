import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { updateSession } from "./middleware";

// Runs the real gate and the real Supabase client; only the network is
// faked. The session cookie belongs to the browser, so an attacker who has
// a password can rewrite the user record inside it (2026-12-21).

const USER_ID = "11111111-1111-4111-8111-111111111111";
const FACTOR = { id: "f1", factor_type: "totp", status: "verified" };
const serverUser = { id: USER_ID, aud: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, factors: [FACTOR] };

function b64(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function requestWith(aal: "aal1" | "aal2", cookieFactors: unknown[], path = "/dashboard"): NextRequest {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aal, exp })}.${b64("sig")}`;
  const session = {
    access_token: token,
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { ...serverUser, factors: cookieFactors },
  };
  return new NextRequest(`https://podhq.test${path}`, {
    headers: { cookie: `sb-project-auth-token=base64-${b64(session)}` },
  });
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("SUPABASE_ANON_KEY", "anon");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      const body = url.includes("/auth/v1/user") ? serverUser : url.includes("users_gyms") ? [{ role: "admin" }] : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    })
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("updateSession MFA gate", () => {
  it("sends a password-only session to the code page", async () => {
    const res = await updateSession(requestWith("aal1", [FACTOR]));
    expect(res.headers.get("location")).toContain("/login/mfa");
  });

  it("still does when the cookie's user record says there is no authenticator", async () => {
    for (const path of ["/dashboard", "/api/pods/members"]) {
      const res = await updateSession(requestWith("aal1", [], path));
      expect(res.headers.get("location")).toContain("/login/mfa");
    }
  });

  it("lets a session through once the code was entered", async () => {
    const res = await updateSession(requestWith("aal2", [FACTOR]));
    expect(res.headers.get("location")).toBeNull();
  });
});
