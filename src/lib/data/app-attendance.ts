import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { unlocksToAttendance, type AppUnlock, type AttendanceRow } from "@/lib/app-visits";
import { APP_ONLY_GYMS, PURCHASE_REASONS, type GymName } from "./types";

// Members figures for gyms with no GymFlow attendance feed (2026-12-18:
// Croydon), from the app's own door unlocks and purchases. A member is
// someone who has bought a pack or membership; a signup alone is a lead.

const PAGE_SIZE = 1000;
const IN_CHUNK = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

async function fetchUnlocks(gym: GymName, startMonth: string, endMonth: string): Promise<AppUnlock[]> {
  const admin = createAdminClient();
  // A day either side of the UTC month edges: unlocksToAttendance does the
  // exact cut on London dates.
  const [endYear, endMon] = endMonth.split("-").map(Number);
  const start = new Date(Date.parse(`${startMonth}-01T00:00:00Z`) - DAY_MS).toISOString();
  const end = new Date(Date.UTC(endYear, endMon, 1) + DAY_MS).toISOString();

  const unlocks: AppUnlock[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("pod_access_events")
      .select("id, member_id, attempted_at, members(name), bookings!inner(gym)")
      .eq("bookings.gym", gym)
      .eq("success", true)
      .gte("attempted_at", start)
      .lt("attempted_at", end)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
      .returns<{ id: number; member_id: number; attempted_at: string; members: { name: string } | null }[]>();
    if (error) throw error;

    const page = data ?? [];
    for (const row of page) {
      unlocks.push({ memberId: row.member_id, name: row.members?.name ?? "Unknown member", attemptedAt: row.attempted_at });
    }
    if (page.length < PAGE_SIZE) break;
  }
  return unlocks;
}

async function filterPaying(memberIds: number[]): Promise<Set<number>> {
  const admin = createAdminClient();
  const paying = new Set<number>();
  for (let i = 0; i < memberIds.length; i += IN_CHUNK) {
    const ids = memberIds.slice(i, i + IN_CHUNK);
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data, error } = await admin
        .from("credits")
        .select("member_id")
        .in("member_id", ids)
        .in("reason", PURCHASE_REASONS)
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) throw error;

      const page = (data ?? []) as { member_id: number }[];
      for (const row of page) paying.add(row.member_id);
      if (page.length < PAGE_SIZE) break;
    }
  }
  return paying;
}

/**
 * Attendance-shaped rows for app-only gyms, months inclusive. `gym` null =
 * every app-only gym. Empty for a GymFlow gym, whose visits come from the
 * `attendance` table, so adding this to those rows never counts twice.
 */
export async function getAppAttendance(gym: GymName | null, startMonth: string, endMonth: string): Promise<AttendanceRow[]> {
  const gyms = APP_ONLY_GYMS.filter((g) => gym === null || g === gym);
  const perGym = await Promise.all(
    gyms.map(async (g) => {
      const unlocks = await fetchUnlocks(g, startMonth, endMonth);
      const paying = await filterPaying([...new Set(unlocks.map((u) => u.memberId))]);
      return unlocksToAttendance(g, unlocks, paying, startMonth, endMonth);
    })
  );
  return perGym.flat();
}

/** Everyone at an app-only gym who has ever bought a pack or membership. Null for a GymFlow gym or "all gyms". */
export async function countPayingMembers(gym: GymName | null): Promise<number | null> {
  if (!gym || !APP_ONLY_GYMS.includes(gym)) return null;
  const admin = createAdminClient();
  const ids = new Set<number>();
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("credits")
      .select("id, member_id, members!inner(gym)")
      .eq("members.gym", gym)
      .in("reason", PURCHASE_REASONS)
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
      .returns<{ id: number; member_id: number }[]>();
    if (error) throw error;

    const page = data ?? [];
    for (const row of page) ids.add(row.member_id);
    if (page.length < PAGE_SIZE) break;
  }
  return ids.size;
}
