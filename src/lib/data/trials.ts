import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTrialStatus, type TrialStatus } from "@/lib/trial-status";
import type { GymName } from "./types";

export interface TrialMember {
  id: number;
  name: string;
  gym: GymName;
  authUserId: string | null;
  marketingConsent: boolean;
  trialActivatedAt: string | null;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
  status: TrialStatus;
}

interface TrialMemberRow {
  id: number;
  name: string;
  gym: string;
  auth_user_id: string | null;
  marketing_consent_at: string | null;
  trial_activated_at: string | null;
  trial_started_at: string | null;
  trial_expires_at: string | null;
}

const PAGE = 1000;

/** Every app member who has ever tapped "Start my free trial", newest first, with their trial tag. */
export async function getTrialMembers(gym: GymName | null): Promise<TrialMember[]> {
  const admin = createAdminClient();
  const rows: TrialMemberRow[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = admin
      .from("members")
      .select("id, name, gym, auth_user_id, marketing_consent_at, trial_activated_at, trial_started_at, trial_expires_at")
      .or("trial_activated_at.not.is.null,trial_started_at.not.is.null")
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (gym) query = query.eq("gym", gym);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data ?? []) as TrialMemberRow[]));
    if (!data || data.length < PAGE) break;
  }

  const withMembership = new Set<number>();
  for (let i = 0; i < rows.length; i += 200) {
    const ids = rows.slice(i, i + 200).map((r) => r.id);
    const { data, error } = await admin.from("memberships").select("member_id").eq("status", "active").in("member_id", ids);
    if (error) throw error;
    for (const m of data ?? []) withMembership.add(m.member_id as number);
  }

  const now = new Date();
  return rows.flatMap((r) => {
    const stamps = { trialActivatedAt: r.trial_activated_at, trialStartedAt: r.trial_started_at, trialExpiresAt: r.trial_expires_at };
    const status = getTrialStatus(stamps, withMembership.has(r.id), now);
    if (!status) return [];
    return [
      {
        id: r.id,
        name: r.name,
        gym: r.gym as GymName,
        authUserId: r.auth_user_id,
        marketingConsent: r.marketing_consent_at !== null,
        ...stamps,
        status,
      },
    ];
  });
}

/** One member's trial tag, for their profile page (null = never started a trial). */
export async function getTrialStatusForMember(memberId: number): Promise<TrialStatus | null> {
  const admin = createAdminClient();
  const [{ data: m, error }, { data: membership, error: membershipError }] = await Promise.all([
    admin.from("members").select("trial_activated_at, trial_started_at, trial_expires_at").eq("id", memberId).maybeSingle(),
    admin.from("memberships").select("id").eq("member_id", memberId).eq("status", "active").maybeSingle(),
  ]);
  if (error) throw error;
  if (membershipError) throw membershipError;
  if (!m) return null;
  return getTrialStatus(
    { trialActivatedAt: m.trial_activated_at, trialStartedAt: m.trial_started_at, trialExpiresAt: m.trial_expires_at },
    membership !== null
  );
}
