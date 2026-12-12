// Automatic trial tags for the member app's 10-day Pod Coach trial
// (podhq-client trial-state.ts; columns from 0047_member_trial.sql).
// Derived from the trial stamps + whether the member has an active paid
// membership — nothing stored, so a tag can never drift from the data.
// Shown on /trials, the dashboard and the member profile, and synced to
// Brevo as the TRIAL_STATUS contact attribute (/api/trials/brevo-sync).

export type TrialStatus = "pending" | "active" | "expired" | "converted";

export const TRIAL_STATUSES: TrialStatus[] = ["pending", "active", "expired", "converted"];

export const TRIAL_STATUS_LABELS: Record<TrialStatus, string> = {
  pending: "Trial pending",
  active: "Trial active",
  expired: "Trial expired",
  converted: "Converted",
};

export interface TrialStamps {
  trialActivatedAt: string | null;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
}

/**
 * null = never tapped "Start my free trial".
 * pending   — tapped Start, hasn't finished Pod Coach onboarding (clock not started)
 * active    — inside the 10 days
 * expired   — 10 days up, no active paid membership
 * converted — took the trial (clock started) and now has an active paid membership
 */
export function getTrialStatus(t: TrialStamps, hasActiveMembership: boolean, now: Date = new Date()): TrialStatus | null {
  if (!t.trialActivatedAt && !t.trialStartedAt) return null;
  if (!t.trialStartedAt) return "pending";
  if (hasActiveMembership) return "converted";
  if (t.trialExpiresAt && new Date(t.trialExpiresAt) > now) return "active";
  return "expired";
}

export interface TrialSummary {
  pending: number;
  active: number;
  expired: number;
  converted: number;
  /** converted / (expired + converted): of the trials that have finished, the share that went on to pay. null when none have finished. */
  conversionRate: number | null;
}

export function summariseTrials(statuses: TrialStatus[]): TrialSummary {
  const counts = { pending: 0, active: 0, expired: 0, converted: 0 };
  for (const s of statuses) counts[s]++;
  const finished = counts.expired + counts.converted;
  return { ...counts, conversionRate: finished > 0 ? counts.converted / finished : null };
}
