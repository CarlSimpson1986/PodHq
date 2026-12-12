import "server-only";
import { getDecryptedBrevoConfig } from "@/lib/data/brevo-config";
import type { GymName } from "@/lib/data/types";

// Writes a member's Pod Coach trial tag onto their contact in their gym's
// own Brevo account, as two contact attributes a campaign/automation can
// filter on: TRIAL_STATUS ("Trial active", "Trial expired", ...) and
// TRIAL_ENDS (date). Update-only (PUT): a member who never gave marketing
// consent was never added to Brevo (lead nurture, 0106), so a 404 here
// means "not in Brevo" and they're skipped — this never creates contacts.

const BREVO = "https://api.brevo.com/v3";

export type TrialSyncResult = "synced" | "not_in_brevo" | "no_config" | "failed";

const attributesReady = new Set<string>();

// Brevo needs an attribute to exist before a contact can carry it. Created
// once per account on first use; 400 = it already exists, which is fine.
async function ensureAttributes(apiKey: string): Promise<boolean> {
  if (attributesReady.has(apiKey)) return true;
  for (const [name, type] of [
    ["TRIAL_STATUS", "text"],
    ["TRIAL_ENDS", "date"],
  ] as const) {
    const res = await fetch(`${BREVO}/contacts/attributes/normal/${name}`, {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ type }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok && res.status !== 400) {
      console.error("[brevo-trial] could not create attribute", { name, status: res.status });
      return false;
    }
  }
  attributesReady.add(apiKey);
  return true;
}

export async function syncTrialTagToBrevo(
  gym: GymName,
  email: string,
  statusLabel: string,
  trialExpiresAt: string | null
): Promise<TrialSyncResult> {
  const config = await getDecryptedBrevoConfig(gym);
  if (!config) return "no_config";
  if (!(await ensureAttributes(config.apiKey))) return "failed";

  const attributes: Record<string, string> = { TRIAL_STATUS: statusLabel };
  if (trialExpiresAt) attributes.TRIAL_ENDS = trialExpiresAt.slice(0, 10);

  const res = await fetch(`${BREVO}/contacts/${encodeURIComponent(email)}?identifierType=email_id`, {
    method: "PUT",
    headers: { "api-key": config.apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ attributes }),
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) return "synced";
  if (res.status === 404) return "not_in_brevo";
  console.error("[brevo-trial] contact update failed", { gym, status: res.status });
  return "failed";
}
