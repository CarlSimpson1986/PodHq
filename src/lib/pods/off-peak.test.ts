import { describe, expect, it } from "vitest";
import { isOffPeakSlot, offPeakTimesLabel } from "./off-peak";

const CROYDON = [0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 21, 22, 23];

describe("isOffPeakSlot", () => {
  it.each([
    ["2027-01-11T10:00:00Z", true],
    ["2027-01-11T15:00:00Z", true],
    ["2027-01-11T16:00:00Z", false],
    ["2027-01-11T21:00:00Z", true],
    ["2027-01-11T05:00:00Z", true],
    ["2027-01-11T06:00:00Z", false],
    // British Summer Time: 10am and 4pm in the UK.
    ["2027-07-12T09:00:00Z", true],
    ["2027-07-12T15:00:00Z", false],
  ])("%s is off-peak: %s", (slot, expected) => {
    expect(isOffPeakSlot(new Date(slot), CROYDON)).toBe(expected);
  });

  it("is never off-peak at a gym without off-peak hours", () => {
    expect(isOffPeakSlot(new Date("2027-01-11T10:00:00Z"), [])).toBe(false);
  });
});

describe("offPeakTimesLabel", () => {
  it("reads as Croydon's times, joined across midnight", () => {
    expect(offPeakTimesLabel(CROYDON)).toBe("10am to 4pm and 9pm to 6am");
  });

  it("handles none, all day and midday", () => {
    expect(offPeakTimesLabel([])).toBe("");
    expect(offPeakTimesLabel(Array.from({ length: 24 }, (_, i) => i))).toBe("all day");
    expect(offPeakTimesLabel([12, 13, 23])).toBe("midday to 2pm and 11pm to midnight");
  });
});
