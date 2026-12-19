import { describe, it, expect, vi, beforeEach } from "vitest";
import type { GymScope } from "@/lib/auth/gym-scope";
import { GYM_NAMES } from "@/lib/data/types";

// Mirrors the live mapping tables: six Kisi gyms, three PDK gyms. Hackney and
// Crewe are in neither table because they're on a separate Kisi organisation.
const KISI_GYMS = [
  "Aylesbury Berryfields",
  "Berkhamsted",
  "Milton Keynes",
  "Basingstoke",
  "Oxford East",
  "Kingston upon Thames",
];
const PDK_GYMS = ["Croydon", "Fairford Leys", "Hove"];
const SEPARATE_ORG_GYMS = ["Hackney", "Crewe"];

interface RevenueRow {
  gym: string;
  sold_to: string | null;
  category: "MEMBERSHIP" | "CREDIT_PACK";
  report_month: string;
}

let revenueRows: RevenueRow[] = [];
let revenueGymFilters: string[] = [];

/** Thenable like the real PostgREST builder: awaited with or without a trailing .eq(). */
function revenueQuery() {
  let gymFilter: string | null = null;
  let monthFilter: string[] | null = null;
  const builder = {
    select: () => builder,
    range: () => builder,
    order: () => builder,
    in: (column: string, values: string[]) => {
      if (column === "report_month") monthFilter = values;
      return builder;
    },
    eq: (column: string, value: string) => {
      if (column === "gym") {
        gymFilter = value;
        revenueGymFilters.push(value);
      }
      return builder;
    },
    then: (resolve: (result: { data: RevenueRow[]; error: null }) => void) =>
      resolve({
        data: revenueRows.filter(
          (row) => (!gymFilter || row.gym === gymFilter) && (!monthFilter || monthFilter.includes(row.report_month))
        ),
        error: null,
      }),
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === "Revenue") return revenueQuery();
      const gyms = table === "kisi_place_gyms" ? KISI_GYMS : PDK_GYMS;
      return { select: async () => ({ data: gyms.map((gym) => ({ gym })), error: null }) };
    },
  }),
}));

import { executeAssistTool, resolveAssistContext } from "./tools";
import type { MemberCounts, GymDoorSystemRow } from "@/lib/data/gym-door-systems";

const ADMIN: GymScope = { role: "admin", gym: null };
const OWNER: GymScope = { role: "owner", gym: "Hove" };
const MONTH = { month: "2026-09" };

const paying = (ctx: ReturnType<typeof resolveAssistContext>, input: unknown = MONTH) =>
  executeAssistTool("get_member_counts_by_gym", input, ctx) as Promise<MemberCounts>;

describe("Pod Assist door system tools", () => {
  beforeEach(() => {
    revenueGymFilters = [];
    const row = (gym: string, sold_to: string, category: RevenueRow["category"]): RevenueRow => ({
      gym,
      sold_to,
      category,
      report_month: "2026-09",
    });
    revenueRows = [
      row("Basingstoke", "A", "MEMBERSHIP"),
      row("Basingstoke", "A", "MEMBERSHIP"),
      row("Basingstoke", "B", "CREDIT_PACK"),
      row("Berkhamsted", "A", "MEMBERSHIP"),
      row("Hove", "C", "MEMBERSHIP"),
      row("Hackney", "D", "CREDIT_PACK"),
    ];
  });

  it("reports Hackney and Crewe as Kisi without door data", async () => {
    const rows = (await executeAssistTool(
      "get_gym_door_systems",
      {},
      resolveAssistContext(ADMIN)
    )) as GymDoorSystemRow[];
    const rowOf = (gym: string) => rows.find((row) => row.gym === gym);

    expect(rows).toHaveLength(GYM_NAMES.length);
    expect(rowOf("Basingstoke")).toMatchObject({ doorSystem: "kisi", doorDataConnected: true });
    expect(rowOf("Hove")).toMatchObject({ doorSystem: "pdk", doorDataConnected: true });
    expect(rowOf("Hackney")).toMatchObject({ doorSystem: "kisi", doorDataConnected: false });
    expect(rowOf("Crewe")).toMatchObject({ doorSystem: "kisi", doorDataConnected: false });
    expect(rows.filter((row) => row.doorSystem === "not_connected")).toEqual([]);
  });

  it("totals Kisi gyms only, counting each customer once per gym", async () => {
    const result = await paying(resolveAssistContext(ADMIN));

    // Basingstoke A + B, Berkhamsted A, Hackney D. Hove is PDK.
    expect(result.totalsByDoorSystem.kisi.members).toBe(4);
    expect(result.totalsByDoorSystem.kisi.gyms).toEqual([...KISI_GYMS, ...SEPARATE_ORG_GYMS].sort((a, b) => a.localeCompare(b)));
    expect(result.totalsByDoorSystem.pdk.members).toBe(1);
    expect(result.totalsByDoorSystem.not_connected.gyms).toEqual([]);
    expect(result.totalMembers).toBe(5);
    expect(result.totalMembershipMembers).toBe(3);
    expect(result.totalPaygMembers).toBe(2);
  });

  it("counts PAYG from this month and the one before, but memberships from this month only", async () => {
    revenueRows = [
      { gym: "Basingstoke", sold_to: "Old member", category: "MEMBERSHIP", report_month: "2026-08" },
      { gym: "Basingstoke", sold_to: "Last month PAYG", category: "CREDIT_PACK", report_month: "2026-08" },
      { gym: "Basingstoke", sold_to: "Too old PAYG", category: "CREDIT_PACK", report_month: "2026-07" },
      { gym: "Basingstoke", sold_to: "Both", category: "MEMBERSHIP", report_month: "2026-09" },
      { gym: "Basingstoke", sold_to: "Both", category: "CREDIT_PACK", report_month: "2026-09" },
      { gym: "Basingstoke", sold_to: null, category: "CREDIT_PACK", report_month: "2026-09" },
    ];
    const result = await paying(resolveAssistContext(ADMIN));
    const basingstoke = result.gyms.find((g) => g.gym === "Basingstoke");

    expect(result.paygMonths).toEqual(["2026-08", "2026-09"]);
    expect(basingstoke).toMatchObject({ membershipMembers: 1, paygMembers: 1, members: 2 });
  });

  it("flags gyms with no Revenue rows rather than presenting them as real zeros", async () => {
    const result = await paying(resolveAssistContext(ADMIN));

    expect(result.gymsWithNoRevenueData).toContain("Crewe");
    expect(result.gymsWithNoRevenueData).not.toContain("Basingstoke");
  });

  it("only ever gives an owner their own gym", async () => {
    const result = await paying(resolveAssistContext(OWNER));

    expect(result.gyms.map((row) => row.gym)).toEqual(["Hove"]);
    expect(result.totalMembers).toBe(1);
    expect(result.totalsByDoorSystem.kisi).toEqual({ gyms: [], members: 0 });
    expect(revenueGymFilters).toEqual(["Hove"]);

    const doors = await executeAssistTool("get_gym_door_systems", {}, resolveAssistContext(OWNER));
    expect(doors).toEqual([{ gym: "Hove", doorSystem: "pdk", doorDataConnected: true }]);
  });

  it("rejects a gym argument, so a prompt can't redirect the tool to another gym", async () => {
    await expect(paying(resolveAssistContext(OWNER), { gym: "Hackney" })).rejects.toThrow();
    expect(revenueGymFilters).toEqual([]);
  });
});
