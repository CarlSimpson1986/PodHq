import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ booking: null as unknown, located: null as unknown, authError: null as unknown, inserted: [] as Record<string, unknown>[] }));
const openPdkDoor = vi.hoisted(() => vi.fn());
const openKisiLock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/pdk-open-door", () => ({ openPdkDoor }));
vi.mock("@/lib/kisi-unlock", () => ({ openKisiLock }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: state.authError ? null : { email: "member@example.test" } }, error: state.authError }) } },
    from: (table: string) => {
      const query: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "order", "limit", "update"]) query[m] = () => query;
      query.maybeSingle = async () => ({ data: table === "bookings" ? state.booking : state.located, error: null });
      query.insert = async (row: Record<string, unknown>) => {
        state.inserted.push(row);
        return { error: null };
      };
      return query;
    },
  }),
}));

import { openDoorForBooking } from "./door-help";

const ADMIN = { role: "admin", gym: null } as const;
const booking = (change: object = {}) => ({
  id: 1,
  gym: "Croydon",
  status: "booked",
  slot_start: new Date().toISOString(),
  member_id: 9,
  pod_resources: {
    label: "Gym",
    slot_duration_minutes: 60,
    access_provider: "pdk",
    kisi_lock_id: null,
    provider_config: { systemId: "s", cloudNodeId: "c", deviceId: "room-door", entranceDeviceId: "main-door", accessGroup: "Gym Access" },
    latitude: 1,
    longitude: 1,
    unlock_radius_meters: 300,
  },
  members: {
    name: "Test Member",
    mobile_number: "1",
    gender: "x",
    address_line1: "x",
    address_city: "x",
    address_postcode: "x",
    waiver_signed_at: "2026-01-01",
    auth_user_id: "u",
    pdk_holder_id: "h",
  },
  ...change,
});

describe("openDoorForBooking", () => {
  beforeEach(() => {
    state.booking = booking();
    state.located = { attempted_at: new Date().toISOString(), distance_meters: 20, success: false, kisi_response: "503" };
    state.inserted = [];
    state.authError = null;
    openPdkDoor.mockReset().mockResolvedValue({ status: "ok", holderId: "h" });
    openKisiLock.mockReset();
  });

  it("opens the door that was asked for and logs it as staff", async () => {
    expect((await openDoorForBooking(1, "entrance", ADMIN, false)).status).toBe("ok");
    expect(openPdkDoor.mock.calls[0][0]).toMatchObject({ deviceId: "main-door", groupName: "Gym Access" });
    expect(state.inserted[0].kisi_response).toBe("main door: 200 OK (via podHQ/PDK) (opened by staff)");
  });

  it("lets an owner open their own gym's door only", async () => {
    expect((await openDoorForBooking(1, "room", { role: "owner", gym: "Croydon" }, false)).status).toBe("ok");
    expect((await openDoorForBooking(1, "room", { role: "owner", gym: "Hove" }, false)).status).toBe("not_found");
    expect(openPdkDoor).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a cancelled booking", { status: "cancelled" }],
    ["a finished session", { slot_start: new Date(Date.now() - 2 * 3600_000).toISOString() }],
    ["no waiver", { members: { ...booking().members, waiver_signed_at: null } }],
  ])("never opens for %s", async (_name, change) => {
    state.booking = booking(change);
    expect((await openDoorForBooking(1, "room", ADMIN, false)).status).toBe("blocked");
    expect(openPdkDoor).not.toHaveBeenCalled();
  });

  it("never opens without a recent location", async () => {
    state.located = null;
    expect((await openDoorForBooking(1, "room", ADMIN, false)).status).toBe("blocked");
    expect(openPdkDoor).not.toHaveBeenCalled();
  });

  it("says so when the door system fails", async () => {
    openPdkDoor.mockResolvedValue({ status: "error", message: "503" });
    expect((await openDoorForBooking(1, "room", ADMIN, false)).status).toBe("failed");
    expect(state.inserted[0]).toMatchObject({ success: false });
  });

  it("asks staff first when the latest location is too far away, even from an old page", async () => {
    state.located = { attempted_at: new Date().toISOString(), distance_meters: 640, success: false, kisi_response: "x" };
    expect((await openDoorForBooking(1, "room", ADMIN, false)).status).toBe("confirm");
    expect(openPdkDoor).not.toHaveBeenCalled();
    expect((await openDoorForBooking(1, "room", ADMIN, true)).status).toBe("ok");
  });

  it("never links someone in PDK without their email", async () => {
    state.authError = { message: "timeout" };
    await openDoorForBooking(1, "room", ADMIN, false);
    expect(openPdkDoor.mock.calls[0][0]).toMatchObject({ holderId: "h", newHolder: undefined });
    state.booking = booking({ members: { ...booking().members, pdk_holder_id: null } });
    expect((await openDoorForBooking(1, "room", ADMIN, false)).status).toBe("blocked");
    expect(openPdkDoor).toHaveBeenCalledTimes(1);
  });

  it("tells a refusal apart from no answer", async () => {
    openPdkDoor.mockResolvedValue({ status: "error", message: "403: holder disabled" });
    expect(await openDoorForBooking(1, "room", ADMIN, false)).toMatchObject({ message: expect.stringContaining("refused") });
    openPdkDoor.mockResolvedValue({ status: "error", message: "PDK request timed out." });
    expect(await openDoorForBooking(1, "room", ADMIN, false)).toMatchObject({ message: expect.stringContaining("didn't answer") });
  });
});
