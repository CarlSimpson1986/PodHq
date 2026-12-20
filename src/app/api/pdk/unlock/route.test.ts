import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const pdk = vi.hoisted(() => ({
  addToAccessGroup: vi.fn(),
  ensureAccessHolder: vi.fn(),
  getSystemToken: vi.fn(),
  holderExists: vi.fn(),
  virtualRead: vi.fn(),
}));
const state = vi.hoisted(() => ({ appManages: true, rpc: vi.fn() }));

vi.mock("@/lib/pdk", () => ({ ...pdk, DEFAULT_ACCESS_GROUP: "Booking Access" }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { app_manages_access_group: state.appManages }, error: null }),
        }),
      }),
    }),
    rpc: state.rpc,
  }),
}));

import { POST } from "./route";

const OK = { ok: true, status: 200, detail: "" };
const fail = (status: number) => ({ ok: false, status, detail: `${status}: nope` });

async function unlock(body: object = {}, secret = "s3cret") {
  const promise = POST(
    new NextRequest("http://localhost/api/pdk/unlock", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      body: JSON.stringify({
        systemId: "sys",
        cloudNodeId: "node",
        deviceId: "door",
        holderId: "old",
        newHolder: { firstName: "A", lastName: "B", email: null },
        ...body,
      }),
    })
  );
  await vi.runAllTimersAsync();
  const res = await promise;
  return { status: res.status, body: await res.json() };
}

describe("POST /api/pdk/unlock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.PDK_PROXY_SECRET = "s3cret";
    state.appManages = true;
    state.rpc.mockReset().mockResolvedValue({ error: null });
    for (const fn of Object.values(pdk)) fn.mockReset();
    pdk.getSystemToken.mockResolvedValue("token");
    pdk.holderExists.mockResolvedValue(true);
    pdk.ensureAccessHolder.mockResolvedValue("new");
  });

  it("refuses the wrong secret without touching the door", async () => {
    expect((await unlock({}, "wrong")).status).toBe(401);
    expect(pdk.virtualRead).not.toHaveBeenCalled();
  });

  it("opens first time without healing anything", async () => {
    pdk.virtualRead.mockResolvedValue(OK);
    const { body } = await unlock();
    expect(body).toMatchObject({ status: "ok", holderId: "old", healedBySecondTry: false, relinked: false });
    expect(pdk.virtualRead).toHaveBeenCalledTimes(1);
    expect(pdk.ensureAccessHolder).not.toHaveBeenCalled();
  });

  it("links a first-time member", async () => {
    pdk.virtualRead.mockResolvedValue(OK);
    const { body } = await unlock({ holderId: undefined });
    expect(body).toMatchObject({ status: "ok", holderId: "new", relinked: false });
  });

  it("reports a second try after a door system error", async () => {
    pdk.virtualRead.mockResolvedValueOnce(fail(503)).mockResolvedValueOnce(OK);
    expect((await unlock()).body.healedBySecondTry).toBe(true);
  });

  it("doesn't blame the door when access was still settling", async () => {
    pdk.virtualRead.mockResolvedValueOnce(fail(403)).mockResolvedValueOnce(OK);
    expect((await unlock()).body).toMatchObject({ status: "ok", healedBySecondTry: false });
  });

  it("re-adds to the group on retry where GymFlow manages it", async () => {
    state.appManages = false;
    pdk.virtualRead.mockResolvedValueOnce(fail(403)).mockResolvedValueOnce(OK);
    expect((await unlock()).status).toBe(200);
    expect(pdk.addToAccessGroup).toHaveBeenCalledTimes(1);
  });

  it("makes a new link when the saved one is gone, with a removal time on record", async () => {
    pdk.addToAccessGroup.mockRejectedValueOnce(new Error("404")).mockResolvedValue(undefined);
    pdk.holderExists.mockResolvedValue(false);
    pdk.virtualRead.mockResolvedValue(OK);
    const { body } = await unlock();
    expect(body).toMatchObject({ status: "ok", holderId: "new", relinked: true });
    expect(state.rpc).toHaveBeenLastCalledWith("upsert_pdk_access_grant", expect.objectContaining({ p_holder_id: "new" }));
  });

  it("never re-links a holder that still exists, such as a disabled one", async () => {
    pdk.virtualRead.mockResolvedValue(fail(403));
    const { status, body } = await unlock();
    expect(status).toBe(502);
    expect(body).toMatchObject({ holderId: "old", relinked: false });
    expect(pdk.ensureAccessHolder).not.toHaveBeenCalled();
    expect(pdk.virtualRead).toHaveBeenCalledTimes(2);
  });

  it("stops after one re-link", async () => {
    pdk.holderExists.mockResolvedValue(false);
    pdk.virtualRead.mockResolvedValue(fail(404));
    expect((await unlock()).status).toBe(502);
    expect(pdk.ensureAccessHolder).toHaveBeenCalledTimes(1);
    expect(pdk.virtualRead).toHaveBeenCalledTimes(4);
  });
});
