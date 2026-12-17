import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuthEvent } from "@/lib/audit";
import type { GymName } from "@/lib/data/types";
import { VISITS_PER_REWARD } from "@/lib/rewards-rules";

// Member rewards (2026-12-14, visit card from 2026-12-17), podHq side:
// each gym's on/off switch and a member's visit card on their profile.
// Visits and free session credits are written by podhq-client's
// /api/rewards/award cron; tables in 0120_member_points.sql and 0124.

interface StaffActor {
  userId: string;
  email: string;
}

const HISTORY_LENGTH = 10;

export async function getGymRewardsEnabled(gym: GymName): Promise<boolean> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("gym_rewards_settings").select("rewards_enabled").eq("gym", gym).maybeSingle<{ rewards_enabled: boolean }>();
  if (error) throw new Error(error.message);
  // No row = on (the default).
  return data?.rewards_enabled ?? true;
}

export async function setGymRewardsEnabled(gym: GymName, enabled: boolean, actor: StaffActor): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("gym_rewards_settings")
    .upsert({ gym, rewards_enabled: enabled, updated_by: actor.userId, updated_at: new Date().toISOString() }, { onConflict: "gym" });
  if (error) throw new Error(error.message);
  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "setup_rewards_enabled_set",
    detail: JSON.stringify({ gym, enabled }),
  });
}

export interface MemberVisitCard {
  totalVisits: number;
  onCard: number;
  freeSessionsEarned: number;
  excluded: boolean;
  /** Most recent counted visit days (London dates), newest first. */
  recentVisits: string[];
}

export async function getMemberVisitCard(gym: GymName, memberId: number): Promise<MemberVisitCard | null> {
  const admin = createAdminClient();
  const { data: member, error: memberError } = await admin
    .from("members")
    .select("id, rewards_excluded")
    .eq("id", memberId)
    .eq("gym", gym)
    .maybeSingle<{ id: number; rewards_excluded: boolean }>();
  if (memberError) throw new Error(memberError.message);
  if (!member) return null;

  const [visitsResult, rewardsResult] = await Promise.all([
    admin
      .from("points_ledger")
      .select("source_key", { count: "exact" })
      .eq("member_id", memberId)
      .eq("reason", "visit")
      .order("source_key", { ascending: false })
      .limit(HISTORY_LENGTH),
    admin
      .from("credits")
      .select("id", { count: "exact", head: true })
      .eq("member_id", memberId)
      .eq("reason", "visit_reward")
      .gt("amount", 0),
  ]);
  if (visitsResult.error) throw new Error(visitsResult.error.message);
  if (rewardsResult.error) throw new Error(rewardsResult.error.message);

  const totalVisits = visitsResult.count ?? 0;
  return {
    totalVisits,
    onCard: totalVisits % VISITS_PER_REWARD,
    freeSessionsEarned: rewardsResult.count ?? 0,
    excluded: member.rewards_excluded,
    recentVisits: (visitsResult.data ?? []).map((r: { source_key: string }) => r.source_key),
  };
}

export type SetRewardsExcludedResult = { status: "ok" } | { status: "not_found" } | { status: "error"; message: string };

export async function setMemberRewardsExcluded(
  gym: GymName,
  memberId: number,
  excluded: boolean,
  actor: StaffActor
): Promise<SetRewardsExcludedResult> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("members")
    .update({ rewards_excluded: excluded })
    .eq("id", memberId)
    .eq("gym", gym)
    .select("id")
    .maybeSingle();
  if (error) return { status: "error", message: error.message };
  if (!data) return { status: "not_found" };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_rewards_excluded_set",
    detail: JSON.stringify({ gym, memberId, excluded }),
  });
  return { status: "ok" };
}
