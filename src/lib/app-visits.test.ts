import { describe, expect, it } from "vitest";
import { latestMembersMonth, unlocksToAttendance } from "./app-visits";

const unlock = (memberId: number, attemptedAt: string) => ({ memberId, name: `Member ${memberId}`, attemptedAt });
const run = (unlocks: ReturnType<typeof unlock>[], paying: number[], start = "2026-12", end = "2026-12") =>
  unlocksToAttendance("Croydon", unlocks, new Set(paying), start, end);

describe("unlocksToAttendance", () => {
  it("counts one visit a day however many doors are opened", () => {
    const rows = run(
      [unlock(1, "2026-12-10T10:00:00Z"), unlock(1, "2026-12-10T10:01:00Z"), unlock(1, "2026-12-12T09:00:00Z")],
      [1]
    );
    expect(rows).toEqual([
      {
        gym: "Croydon",
        user_member_id: "1",
        first_name: "Member 1",
        last_name: "",
        attendance: 2,
        last_attended: "2026-12-12T09:00:00Z",
      },
    ]);
  });

  it("leaves out people who have never bought anything", () => {
    expect(run([unlock(1, "2026-12-10T10:00:00Z"), unlock(2, "2026-12-10T10:00:00Z")], [2])).toHaveLength(1);
  });

  it("uses London days and months, not UTC", () => {
    // 23:30 UTC on 31 July is 00:30 on 1 August in London (BST).
    expect(run([unlock(1, "2026-07-31T23:30:00Z")], [1], "2026-07", "2026-07")).toEqual([]);
    expect(run([unlock(1, "2026-07-31T23:30:00Z")], [1], "2026-08", "2026-08")).toHaveLength(1);
  });
});

describe("latestMembersMonth", () => {
  const now = new Date("2027-01-05T12:00:00Z");
  it("is this month for an app-only gym and last month otherwise", () => {
    expect(latestMembersMonth("Croydon", now)).toBe("2027-01");
    expect(latestMembersMonth("Berkhamsted", now)).toBe("2026-12");
    expect(latestMembersMonth(null, now)).toBe("2026-12");
  });
});
