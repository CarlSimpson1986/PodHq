import { describe, expect, it } from "vitest";
import { getTrialStatus, summariseTrials } from "@/lib/trial-status";

const now = new Date("2026-12-12T12:00:00Z");
const none = { trialActivatedAt: null, trialStartedAt: null, trialExpiresAt: null };
const pending = { ...none, trialActivatedAt: "2026-12-10T10:00:00Z" };
const started = { trialActivatedAt: "2026-12-05T10:00:00Z", trialStartedAt: "2026-12-05T11:00:00Z" };

describe("getTrialStatus", () => {
  it("is null when the trial was never started", () => expect(getTrialStatus(none, false, now)).toBeNull());
  it("is pending before onboarding finishes", () => expect(getTrialStatus(pending, false, now)).toBe("pending"));
  it("stays pending even with a membership (they never used the trial)", () =>
    expect(getTrialStatus(pending, true, now)).toBe("pending"));
  it("is active inside the 10 days", () =>
    expect(getTrialStatus({ ...started, trialExpiresAt: "2026-12-15T11:00:00Z" }, false, now)).toBe("active"));
  it("is expired after the 10 days with no membership", () =>
    expect(getTrialStatus({ ...started, trialExpiresAt: "2026-12-11T11:00:00Z" }, false, now)).toBe("expired"));
  it("is converted with an active membership, during or after the trial", () => {
    expect(getTrialStatus({ ...started, trialExpiresAt: "2026-12-11T11:00:00Z" }, true, now)).toBe("converted");
    expect(getTrialStatus({ ...started, trialExpiresAt: "2026-12-15T11:00:00Z" }, true, now)).toBe("converted");
  });
});

describe("summariseTrials", () => {
  it("counts each tag and the conversion rate of finished trials", () => {
    const s = summariseTrials(["pending", "active", "expired", "expired", "expired", "converted"]);
    expect(s).toMatchObject({ pending: 1, active: 1, expired: 3, converted: 1 });
    expect(s.conversionRate).toBeCloseTo(0.25);
  });
  it("has no conversion rate before any trial finishes", () =>
    expect(summariseTrials(["active", "pending"]).conversionRate).toBeNull());
});
