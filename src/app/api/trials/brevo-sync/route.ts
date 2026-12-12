import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTrialMembers } from "@/lib/data/trials";
import { syncTrialTagToBrevo, type TrialSyncResult } from "@/lib/marketing/brevo-trial";
import { TRIAL_STATUS_LABELS } from "@/lib/trial-status";

// Vercel Cron, daily (vercel.json). Pushes every consenting trial member's
// current trial tag to their gym's Brevo account (src/lib/marketing/
// brevo-trial.ts), so tags that change with time alone (active → expired)
// reach Brevo without any member action. Same CRON_SECRET check as the
// other crons. Members without marketing consent are never sent.
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ status: "error", message: "Unauthorized." }, { status: 401 });
  }

  const admin = createAdminClient();
  const members = (await getTrialMembers(null)).filter((m) => m.marketingConsent && m.authUserId);

  const counts: Record<TrialSyncResult, number> = { synced: 0, not_in_brevo: 0, no_config: 0, failed: 0 };
  for (const m of members) {
    const { data, error } = await admin.auth.admin.getUserById(m.authUserId!);
    const email = data?.user?.email;
    if (error || !email) {
      counts.failed++;
      continue;
    }
    try {
      counts[await syncTrialTagToBrevo(m.gym, email, TRIAL_STATUS_LABELS[m.status], m.trialExpiresAt)]++;
    } catch (err) {
      console.error("[api/trials/brevo-sync]", { memberId: m.id, error: err instanceof Error ? err.message : String(err) });
      counts.failed++;
    }
  }

  return NextResponse.json(
    { status: counts.failed ? "partial" : "ok", considered: members.length, ...counts },
    { status: counts.failed ? 500 : 200 }
  );
}
