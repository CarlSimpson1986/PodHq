import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { GymScope } from "@/lib/auth/gym-scope";
import type { GymName } from "./types";
import { challengeStatus, londonToday, type ChallengeStatus } from "@/lib/challenges/dates";
import type { CreateChallengeInput, UpdateChallengeInput } from "@/lib/validation/challenges";

export interface Challenge {
  id: number;
  title: string;
  description: string | null;
  /** null = network-wide. */
  gym: GymName | null;
  target: number;
  startsOn: string;
  endsOn: string;
  endedAt: string | null;
  status: ChallengeStatus;
  participantCount: number;
  /** Whether the viewer may edit or end it (owners can't touch network-wide or other gyms' challenges). */
  canManage: boolean;
}

interface ChallengeRow {
  id: number;
  title: string;
  description: string | null;
  gym: string | null;
  target: number;
  starts_on: string;
  ends_on: string;
  ended_at: string | null;
}

const SELECT = "id, title, description, gym, target, starts_on, ends_on, ended_at";

export function canManageChallenge(scope: GymScope, gym: string | null): boolean {
  if (scope.role === "admin") return true;
  return gym === scope.gym;
}

function toChallenge(row: ChallengeRow, scope: GymScope, participantCount: number, today: string): Challenge {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    gym: row.gym as GymName | null,
    target: row.target,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    endedAt: row.ended_at,
    status: challengeStatus(row.starts_on, row.ends_on, row.ended_at, today),
    participantCount,
    canManage: canManageChallenge(scope, row.gym),
  };
}

async function getParticipantCounts(challengeIds: number[]): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  if (challengeIds.length === 0) return counts;
  const admin = createAdminClient();
  // Bounded by challenge count x members; well under the 1000-row cap for
  // now, but paged anyway (ROADMAP "Data pipeline").
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("challenge_participants")
      .select("challenge_id, member_id")
      .in("challenge_id", challengeIds)
      .order("challenge_id")
      .order("member_id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const page = data ?? [];
    for (const row of page) counts.set(row.challenge_id, (counts.get(row.challenge_id) ?? 0) + 1);
    if (page.length < PAGE) break;
  }
  return counts;
}

/**
 * Admin: every challenge. Owner: their own gym's plus network-wide ones
 * (shown read-only, since a network-wide challenge belongs to every gym).
 * Newest start date first.
 */
export async function listChallenges(scope: GymScope): Promise<Challenge[]> {
  const admin = createAdminClient();
  let query = admin.from("challenges").select(SELECT).order("starts_on", { ascending: false }).order("id", { ascending: false });
  if (scope.role === "owner") {
    query = query.or(`gym.is.null,gym.eq."${scope.gym}"`);
  }
  const { data, error } = await query.returns<ChallengeRow[]>();
  if (error) throw error;

  const rows = data ?? [];
  const counts = await getParticipantCounts(rows.map((r) => r.id));
  const today = londonToday();
  return rows.map((row) => toChallenge(row, scope, counts.get(row.id) ?? 0, today));
}

async function getChallengeRow(id: number): Promise<ChallengeRow | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("challenges").select(SELECT).eq("id", id).maybeSingle<ChallengeRow>();
  if (error) throw error;
  return data;
}

export async function createChallenge(input: CreateChallengeInput & { gym: GymName | null }, createdBy: string): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin.from("challenges").insert({
    title: input.title,
    description: input.description || null,
    gym: input.gym,
    metric: "sessions",
    target: input.target,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    created_by: createdBy,
  });
  if (error) throw error;
}

export type UpdateChallengeResult = "ok" | "not_found" | "forbidden" | "locked";

/**
 * Title and description can change any time. Dates and target only
 * before the challenge starts, so nobody's goalposts move mid-challenge.
 */
export async function updateChallenge(scope: GymScope, id: number, input: UpdateChallengeInput): Promise<UpdateChallengeResult> {
  const row = await getChallengeRow(id);
  if (!row) return "not_found";
  if (!canManageChallenge(scope, row.gym)) return "forbidden";

  const status = challengeStatus(row.starts_on, row.ends_on, row.ended_at, londonToday());
  const rulesChanged = input.target !== row.target || input.startsOn !== row.starts_on || input.endsOn !== row.ends_on;
  if (status !== "upcoming" && rulesChanged) return "locked";

  const admin = createAdminClient();
  const { error } = await admin
    .from("challenges")
    .update({
      title: input.title,
      description: input.description || null,
      target: input.target,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    })
    .eq("id", id);
  if (error) throw error;
  return "ok";
}

export async function endChallenge(scope: GymScope, id: number): Promise<UpdateChallengeResult> {
  const row = await getChallengeRow(id);
  if (!row) return "not_found";
  if (!canManageChallenge(scope, row.gym)) return "forbidden";
  if (row.ended_at) return "ok";

  const admin = createAdminClient();
  const { error } = await admin.from("challenges").update({ ended_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
  return "ok";
}
