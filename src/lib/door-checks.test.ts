import { describe, expect, it } from "vitest";
import { doorChecks, type DoorCheckInput } from "./door-checks";

const START = Date.parse("2026-12-21T10:00:00Z");
const MIN = 60_000;
const base: DoorCheckInput = {
  now: START,
  status: "booked",
  slotStart: new Date(START).toISOString(),
  slotMinutes: 60,
  accessComplete: true,
  checksLocation: true,
  radiusMetres: 300,
  lastLocation: { at: new Date(START - MIN).toISOString(), distanceMetres: 40 },
};
const run = (change: Partial<DoorCheckInput> = {}) => doorChecks({ ...base, ...change });

describe("doorChecks", () => {
  it("allows a booked member at the gym", () => {
    expect(run()).toMatchObject({ canOpen: true, checks: [{ state: "pass" }, { state: "pass" }, { state: "pass" }] });
  });

  it("blocks outside the booking time, to the minute", () => {
    expect(run({ now: START - 6 * MIN }).canOpen).toBe(false);
    expect(run({ now: START - 5 * MIN }).canOpen).toBe(true);
    expect(run({ now: START + 66 * MIN, lastLocation: { at: new Date(START + 65 * MIN).toISOString(), distanceMetres: 1 } }).canOpen).toBe(false);
  });

  it("blocks a cancelled booking and unfinished details", () => {
    expect(run({ status: "cancelled" }).canOpen).toBe(false);
    expect(run({ accessComplete: false }).canOpen).toBe(false);
  });

  it("blocks with no location, or an old one", () => {
    expect(run({ lastLocation: null }).canOpen).toBe(false);
    expect(run({ lastLocation: { at: new Date(START - 16 * MIN).toISOString(), distanceMetres: 40 } }).canOpen).toBe(false);
  });

  it("warns but lets staff decide when the phone is too far away", () => {
    const result = run({ lastLocation: { at: base.lastLocation!.at, distanceMetres: 640 } });
    expect(result.canOpen).toBe(true);
    expect(result.checks[2]).toMatchObject({ state: "warn" });
    expect(result.checks[2].detail).toContain("640 metres");
  });

  it("tells staff to ring where the gym doesn't check location", () => {
    expect(run({ checksLocation: false, lastLocation: null })).toMatchObject({ canOpen: true });
  });
});
