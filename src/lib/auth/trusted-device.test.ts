import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const state = vi.hoisted(() => ({
  row: null as { factor_id: string } | null,
  error: null as { message: string } | null,
  role: "admin",
  filters: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/gym-scope", () => ({ getGymScope: async () => ({ role: state.role }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    const q = {
      select: () => q,
      eq: (...a: unknown[]) => (state.filters.push(a), q),
      gt: (...a: unknown[]) => (state.filters.push(a), q),
      maybeSingle: async () => ({ data: state.row, error: state.error }),
    };
    return { from: () => q };
  },
}));

import { isTrustedDevice } from "./trusted-device";
import { requireMfaCode } from "./require-mfa-code";

const session = (factorIds: string[], level = "aal1") =>
  ({
    auth: {
      mfa: {
        listFactors: async () => ({ data: { totp: factorIds.map((id) => ({ id })) } }),
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: level } }),
      },
    },
  }) as unknown as SupabaseClient;

beforeEach(() => {
  Object.assign(state, { row: { factor_id: "f1" }, error: null, role: "admin", filters: [] });
});

describe("isTrustedDevice", () => {
  it("trusts an admin's saved device, looked up by hash and user, never the raw token", async () => {
    expect(await isTrustedDevice(session(["f1"]), "u1", "secret")).toBe(true);
    expect(state.filters).toContainEqual(["user_id", "u1"]);
    expect(state.filters.map((f) => f[0])).toContain("expires_at");
    expect(JSON.stringify(state.filters)).not.toContain("secret");
  });
  it("refuses with no cookie, no row, or a database error", async () => {
    expect(await isTrustedDevice(session(["f1"]), "u1", undefined)).toBe(false);
    state.error = { message: "no table" };
    expect(await isTrustedDevice(session(["f1"]), "u1", "t")).toBe(false);
    Object.assign(state, { error: null, row: null });
    expect(await isTrustedDevice(session(["f1"]), "u1", "t")).toBe(false);
  });
  it("refuses once the authenticator was reset, and for owners", async () => {
    expect(await isTrustedDevice(session(["f2"]), "u1", "t")).toBe(false);
    state.role = "owner";
    expect(await isTrustedDevice(session(["f1"]), "u1", "t")).toBe(false);
  });
});

describe("requireMfaCode", () => {
  it("blocks a login that skipped the code and allows one that didn't", async () => {
    expect((await requireMfaCode(session([], "aal1")))?.status).toBe(403);
    expect(await requireMfaCode(session([], "aal2"))).toBeNull();
  });
});
