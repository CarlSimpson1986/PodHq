import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { shiftMonth } from "./dashboard";
import { GYM_NAMES, type GymName } from "./types";

/**
 * Kisi gyms on a different Kisi organisation from the rest (Carl, 2026-12-05).
 * podHQ can't reach that organisation, so they aren't in kisi_place_gyms, but
 * they still count as Kisi gyms.
 */
const KISI_SEPARATE_ORG_GYMS: readonly GymName[] = ["Hackney", "Crewe"];

/** "not_connected" means no known door system. It is not a synonym for Kisi. */
export type GymDoorSystem = "kisi" | "pdk" | "both" | "not_connected";

export interface GymDoorSystemRow {
  gym: GymName;
  doorSystem: GymDoorSystem;
  /** False when podHQ has no link to the gym's door system, so it has no door entry data for it. */
  doorDataConnected: boolean;
}

export interface DoorSystemTotal {
  gyms: GymName[];
  members: number;
}

export interface GymMemberCount {
  /** Paid a MEMBERSHIP in the month. */
  membershipMembers: number;
  /** Bought a CREDIT_PACK in the month or the month before, and isn't a membership member. */
  paygMembers: number;
  members: number;
}

export interface MemberCounts {
  month: string;
  /** The PAYG window: this month and the one before. */
  paygMonths: [string, string];
  /** Every gym in `gyms` is in view. Null means all gyms; a gym name means the result covers that gym only. */
  singleGymInView: GymName | null;
  definition: string;
  gyms: (GymDoorSystemRow & GymMemberCount)[];
  totalMembers: number;
  totalMembershipMembers: number;
  totalPaygMembers: number;
  totalsByDoorSystem: Record<GymDoorSystem, DoorSystemTotal>;
  /** No Revenue rows for the month: either not uploaded yet or genuinely no sales — this can't tell which. */
  gymsWithNoRevenueData: GymName[];
}

// Carl's definition, 2026-11-14: "members" = paying members — anyone on a
// membership that month, plus PAYG customers who bought anything in the
// last two months (this month and the one before).
const MEMBER_DEFINITION =
  "Paying members: customers (Revenue.sold_to) who paid for a membership in the month, plus PAYG customers who bought a credit pack in the month or the month before. Each person counts once per gym (a membership member who also bought a pack is counted as a membership member). Totals add the per-gym counts, so someone who paid at two gyms counts once at each.";

const PAGE_SIZE = 1000;

/**
 * Paged per the 1000-row cap (ROADMAP "Data pipeline"), ordered by id so
 * pages can't skip or repeat rows. Blank sold_to is not a customer.
 */
export async function getMemberCountsByGym(month: string, gym: GymName | null): Promise<Map<GymName, GymMemberCount>> {
  const admin = createAdminClient();
  const paygMonths = [shiftMonth(month, -1), month];
  const membership = new Map<GymName, Set<string>>();
  const payg = new Map<GymName, Set<string>>();
  for (const name of gym ? [gym] : GYM_NAMES) {
    membership.set(name, new Set());
    payg.set(name, new Set());
  }

  let from = 0;
  for (;;) {
    const base = admin
      .from("Revenue")
      .select("gym, sold_to, category, report_month")
      .in("report_month", paygMonths)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    const { data, error } = await (gym ? base.eq("gym", gym) : base);
    if (error) throw error;

    const rows = (data ?? []) as { gym: GymName; sold_to: string | null; category: string; report_month: string }[];
    for (const row of rows) {
      const customer = row.sold_to?.trim();
      if (!customer) continue;
      if (row.category === "MEMBERSHIP" && row.report_month === month) membership.get(row.gym)?.add(customer);
      if (row.category === "CREDIT_PACK") payg.get(row.gym)?.add(customer);
    }

    if (rows.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  const counts = new Map<GymName, GymMemberCount>();
  for (const [name, members] of membership) {
    const paygOnly = [...(payg.get(name) ?? [])].filter((customer) => !members.has(customer)).length;
    counts.set(name, { membershipMembers: members.size, paygMembers: paygOnly, members: members.size + paygOnly });
  }
  return counts;
}

/**
 * Reads the two tables that actually drive door sync (see
 * src/lib/door-history.ts) so this stays correct when a gym changes system.
 * Selects only the `gym` column: system, place and node IDs never reach the
 * caller, which here is an LLM tool.
 */
export async function getGymDoorSystems(gym: GymName | null): Promise<GymDoorSystemRow[]> {
  const admin = createAdminClient();
  const [kisi, pdk] = await Promise.all([
    admin.from("kisi_place_gyms").select("gym"),
    admin.from("gym_pdk_mapping").select("gym"),
  ]);
  if (kisi.error) throw kisi.error;
  if (pdk.error) throw pdk.error;

  const kisiGyms = new Set((kisi.data ?? []).map((row: { gym: string }) => row.gym));
  const pdkGyms = new Set((pdk.data ?? []).map((row: { gym: string }) => row.gym));

  return (gym ? [gym] : [...GYM_NAMES]).map((name) => {
    const onKisi = kisiGyms.has(name) || KISI_SEPARATE_ORG_GYMS.includes(name);
    const onPdk = pdkGyms.has(name);
    const doorSystem: GymDoorSystem = onKisi && onPdk ? "both" : onKisi ? "kisi" : onPdk ? "pdk" : "not_connected";
    return { gym: name, doorSystem, doorDataConnected: kisiGyms.has(name) || onPdk };
  });
}

/**
 * Totals are computed here rather than left to the model, so "how many members
 * at Kisi gyms" is real arithmetic. Pass the caller's resolved gym: an owner
 * only ever gets their own gym's row.
 */
export async function getMemberCounts(gym: GymName | null, month: string): Promise<MemberCounts> {
  const [doorSystems, countsByGym] = await Promise.all([getGymDoorSystems(gym), getMemberCountsByGym(month, gym)]);

  const empty: GymMemberCount = { membershipMembers: 0, paygMembers: 0, members: 0 };
  const gyms = doorSystems.map((row) => ({ ...row, ...(countsByGym.get(row.gym) ?? empty) }));

  const totalsByDoorSystem: Record<GymDoorSystem, DoorSystemTotal> = {
    kisi: { gyms: [], members: 0 },
    pdk: { gyms: [], members: 0 },
    both: { gyms: [], members: 0 },
    not_connected: { gyms: [], members: 0 },
  };
  for (const row of gyms) {
    totalsByDoorSystem[row.doorSystem].gyms.push(row.gym);
    totalsByDoorSystem[row.doorSystem].members += row.members;
  }

  const sum = (key: keyof GymMemberCount) => gyms.reduce((total, row) => total + row[key], 0);
  return {
    month,
    paygMonths: [shiftMonth(month, -1), month],
    singleGymInView: gym,
    definition: MEMBER_DEFINITION,
    gyms,
    totalMembers: sum("members"),
    totalMembershipMembers: sum("membershipMembers"),
    totalPaygMembers: sum("paygMembers"),
    totalsByDoorSystem,
    gymsWithNoRevenueData: gyms.filter((row) => row.members === 0).map((row) => row.gym),
  };
}
