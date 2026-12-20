import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { memberGym: "Croydon" as string | null, balance: 5 };
const insert = vi.fn(async (row: Record<string, unknown>) => ({ error: row ? null : null }));
const log = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: state.memberGym ? { id: 1, gym: state.memberGym } : null, error: null }) }),
      }),
      insert,
    }),
    rpc: async () => ({ data: state.balance, error: null }),
  }),
}));
vi.mock("@/lib/audit", () => ({ logAuthEvent: (e: unknown) => log(e) }));

import { removeCreditFromMember } from "./pods";

const actor = { userId: "u", email: "staff@example.com" };

describe("removeCreditFromMember", () => {
  beforeEach(() => {
    insert.mockClear();
    log.mockClear();
    Object.assign(state, { memberGym: "Croydon", balance: 5 });
  });

  it("writes a negative row of the chosen type and logs who did it", async () => {
    expect(await removeCreditFromMember("Croydon", 1, 2, actor, "pod_offpeak")).toEqual({ status: "ok", newBalance: 3 });
    expect(insert).toHaveBeenCalledWith({ member_id: 1, amount: -2, reason: "manual_grant", credit_type: "pod_offpeak" });
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ eventType: "staff_credit_remove" }));
  });

  it("can take the balance to zero but not below", async () => {
    expect(await removeCreditFromMember("Croydon", 1, 5, actor)).toEqual({ status: "ok", newBalance: 0 });
    insert.mockClear();
    expect(await removeCreditFromMember("Croydon", 1, 6, actor)).toEqual({ status: "not_enough", balance: 5 });
    expect(insert).not.toHaveBeenCalled();
  });

  it("refuses a member of another gym", async () => {
    state.memberGym = "Hove";
    expect(await removeCreditFromMember("Croydon", 1, 1, actor)).toEqual({ status: "not_found" });
    expect(insert).not.toHaveBeenCalled();
  });
});
