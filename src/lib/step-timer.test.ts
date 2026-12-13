import { describe, expect, it } from "vitest";
import { createStepTimer } from "./step-timer";

function fakeClock(...readings: number[]) {
  let i = 0;
  return () => readings[i++];
}

describe("createStepTimer", () => {
  it("records each step's duration and returns the step's result", async () => {
    const timer = createStepTimer(fakeClock(0, 120, 120, 450.6));
    await expect(timer.time("token", async () => "abc")).resolves.toBe("abc");
    await timer.time("open", async () => undefined);
    expect(timer.timings).toEqual({ token: 120, open: 331 });
  });

  it("adds up a step that is timed twice", async () => {
    const timer = createStepTimer(fakeClock(0, 100, 200, 250));
    await timer.time("token", async () => undefined);
    await timer.time("token", async () => undefined);
    expect(timer.timings).toEqual({ token: 150 });
  });

  it("still records a step that throws", async () => {
    const timer = createStepTimer(fakeClock(0, 80));
    await expect(timer.time("group", async () => Promise.reject(new Error("PDK down")))).rejects.toThrow("PDK down");
    expect(timer.timings).toEqual({ group: 80 });
  });
});
