import { describe, it, expect } from "vitest";
import { challengeStatus, daysInclusive, isIsoDate, londonToday } from "./dates";
import { createChallengeSchema } from "@/lib/validation/challenges";

describe("challenge dates", () => {
  it("counts days inclusively, across a clock change", () => {
    expect(daysInclusive("2026-01-01", "2026-01-31")).toBe(31);
    expect(daysInclusive("2026-03-28", "2026-03-30")).toBe(3);
    expect(daysInclusive("2026-05-05", "2026-05-05")).toBe(1);
  });

  it("rejects impossible dates", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-2-3")).toBe(false);
    expect(isIsoDate("2026-02-28")).toBe(true);
  });

  it("works out status from London's date, with ended-early winning", () => {
    expect(challengeStatus("2026-01-10", "2026-01-20", null, "2026-01-09")).toBe("upcoming");
    expect(challengeStatus("2026-01-10", "2026-01-20", null, "2026-01-10")).toBe("active");
    expect(challengeStatus("2026-01-10", "2026-01-20", null, "2026-01-20")).toBe("active");
    expect(challengeStatus("2026-01-10", "2026-01-20", null, "2026-01-21")).toBe("finished");
    expect(challengeStatus("2026-01-10", "2026-01-20", "2026-01-12T09:00:00Z", "2026-01-12")).toBe("finished");
  });

  it("uses the UK date, not UTC, late at night in summer", () => {
    // 23:30 UTC on 30 June is 00:30 BST on 1 July.
    expect(londonToday(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
  });
});

describe("createChallengeSchema", () => {
  const base = { title: "January Kickstart", target: 12, startsOn: "2026-01-01", endsOn: "2026-01-31", gym: null };

  it("accepts a sensible challenge", () => {
    expect(createChallengeSchema.safeParse(base).success).toBe(true);
  });

  it("rejects a target bigger than the number of days", () => {
    const result = createChallengeSchema.safeParse({ ...base, endsOn: "2026-01-05" });
    expect(result.success).toBe(false);
  });

  it("rejects an end date before the start", () => {
    expect(createChallengeSchema.safeParse({ ...base, endsOn: "2025-12-31" }).success).toBe(false);
  });

  it("rejects challenges longer than 92 days", () => {
    expect(createChallengeSchema.safeParse({ ...base, endsOn: "2026-06-30" }).success).toBe(false);
  });
});
