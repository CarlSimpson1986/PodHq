import "server-only";

// Shared PDK (ProdataKey) API helpers — credentials (PDK_CLIENT_ID/
// PDK_CLIENT_SECRET) live only in podHQ, so every PDK call podhq-client
// needs is proxied through podHQ's /api/pdk/* routes and lands here.
// Endpoints verified against developer.pdk.io/web/2.0 (holders, groups)
// 2026-09-23.

// The PDK group that grants door access at a gym — the same group Carl's
// first live-tested holder was in (see 0100_pdk_unlock_test_setup.sql).
// Resolved by exact name at runtime rather than a stored ID. The default;
// a room can name its own group in pod_resources.provider_config.
// accessGroup (0114: Hove's "Brighton" system has no "Booking Access"
// group, only "Gym Access" and "Recovery Access", found 2026-12-12).
export const DEFAULT_ACCESS_GROUP = "Booking Access";

const TIMEOUT_MS = 10000;

// Every unlock used to fetch two fresh tokens (OAuth, then system) before
// touching the door — two extra round trips a member waits through at
// the door each time. Cached per system for a few minutes in the warm
// serverless instance: short enough to sit well inside any sane token
// lifetime, and dropped on a 401 (see virtualRead) so a token revoked
// early costs one failed unlock, not minutes of them.
const TOKEN_CACHE_MS = 5 * 60 * 1000;
const systemTokenCache = new Map<string, { token: string; expiresAt: number }>();

export async function getSystemToken(systemId: string): Promise<string> {
  const cached = systemTokenCache.get(systemId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.token;
  }
  const token = await fetchSystemToken(systemId);
  systemTokenCache.set(systemId, { token, expiresAt: Date.now() + TOKEN_CACHE_MS });
  return token;
}

async function fetchSystemToken(systemId: string): Promise<string> {
  const clientId = process.env.PDK_CLIENT_ID;
  const clientSecret = process.env.PDK_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("PDK not configured.");
  }

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const tokenRes = await fetch("https://accounts.pdk.io/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!tokenRes.ok) {
    throw new Error(`PDK token request failed: ${tokenRes.status}`);
  }
  const { id_token: idToken } = await tokenRes.json();

  const sysTokenRes = await fetch(`https://accounts.pdk.io/api/systems/${systemId}/token`, {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!sysTokenRes.ok) {
    throw new Error(`PDK system token request failed: ${sysTokenRes.status}`);
  }
  const { token } = await sysTokenRes.json();
  return token;
}

// False only when PDK says this holder doesn't exist (404). Any other
// answer, including an error, counts as "exists", so a member is only ever
// re-linked when their saved link is really gone. A holder someone has
// disabled still exists, and stays blocked.
export async function holderExists(systemId: string, systemToken: string, holderId: string): Promise<boolean> {
  try {
    const res = await fetch(`https://systems.pdk.io/${systemId}/holders/${holderId}`, {
      headers: { Authorization: `Bearer ${systemToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status !== 404;
  } catch {
    return true;
  }
}

export interface NewHolder {
  firstName: string;
  lastName: string;
  email: string | null;
}

async function findAccessGroupId(systemId: string, systemToken: string, groupName: string): Promise<string> {
  const res = await fetch(
    `https://systems.pdk.io/${systemId}/groups?search=${encodeURIComponent(groupName)}&per_page=100`,
    { headers: { Authorization: `Bearer ${systemToken}` }, signal: AbortSignal.timeout(TIMEOUT_MS) }
  );
  if (!res.ok) {
    throw new Error(`PDK group lookup failed: ${res.status}`);
  }
  const groups: { id: string; name: string }[] = await res.json();
  const group = groups.find((g) => g.name === groupName);
  if (!group) {
    throw new Error(`PDK group "${groupName}" not found in system ${systemId}`);
  }
  return group.id;
}

// PDK's single-group PUT adds without touching the holder's other groups.
// Also used to re-add a linked holder whose unlock failed: GymFlow manages
// this same group's membership dynamically and may have removed them.
// Re-adding a holder already in the group is NOT a no-op on PDK's side —
// it returns 400 "Group already contains holder." That's the outcome we
// want, so it counts as success. Found live 2026-10-16: at Hove (0107) the
// unlock route adds before every tap, so a member's first tap worked and
// every later one (second door, retry) failed on this 400 before the door
// was ever asked to open.
export async function addToAccessGroup(
  systemId: string,
  systemToken: string,
  holderId: string,
  groupName: string = DEFAULT_ACCESS_GROUP
): Promise<void> {
  const groupId = await findAccessGroupId(systemId, systemToken, groupName);
  const res = await fetch(`https://systems.pdk.io/${systemId}/holders/${holderId}/groups/${groupId}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${systemToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.ok) return;
  const detail = await res.text();
  if (res.status === 400 && /already contains holder/i.test(detail)) return;
  throw new Error(`PDK add-to-group failed: ${res.status}: ${detail}`);
}

// Removes a holder from the access group when their booking's unlock
// window has ended, at gyms where our app (not GymFlow) owns the group —
// see 0107 and /api/pdk/expire-access. A 404 means they're already out.
export async function removeFromAccessGroup(
  systemId: string,
  systemToken: string,
  holderId: string,
  groupName: string = DEFAULT_ACCESS_GROUP
): Promise<void> {
  const groupId = await findAccessGroupId(systemId, systemToken, groupName);
  const res = await fetch(`https://systems.pdk.io/${systemId}/holders/${holderId}/groups/${groupId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${systemToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`PDK remove-from-group failed: ${res.status}: ${await res.text()}`);
  }
}

// Links a member to their PDK holder, reusing an existing one (e.g. from
// GymFlow) when the email matches exactly, otherwise creating one — then
// makes sure it's in the access group. Holders at these gyms carry no
// fob/PIN (confirmed by Carl 2026-09-23 — same credential-less model as
// GymFlow's own), so group membership alone can only ever open a door
// via an API virtual-read, and podhq-client's unlock route already
// enforces the booking window before calling that.
// `addToGroup: false` leaves the group add to the caller — the unlock
// route records a time-limited grant first at app-managed gyms (0107), so
// nobody is ever in the group without a removal time on record.
export async function ensureAccessHolder(
  systemId: string,
  systemToken: string,
  holder: NewHolder,
  { addToGroup = true, groupName = DEFAULT_ACCESS_GROUP }: { addToGroup?: boolean; groupName?: string } = {}
): Promise<string> {
  const base = `https://systems.pdk.io/${systemId}`;
  const auth = { Authorization: `Bearer ${systemToken}` };

  let holderId: string | undefined;

  if (holder.email) {
    // PDK's search is a partial match — filter to an exact,
    // case-insensitive email match ourselves.
    const searchRes = await fetch(
      `${base}/holders?search=${encodeURIComponent(holder.email)}&search_fields=email&per_page=100`,
      { headers: auth, signal: AbortSignal.timeout(TIMEOUT_MS) }
    );
    if (!searchRes.ok) {
      throw new Error(`PDK holder search failed: ${searchRes.status}`);
    }
    const matches: { id: string; email?: string | null }[] = await searchRes.json();
    const target = holder.email.toLowerCase();
    holderId = matches.find((h) => h.email?.toLowerCase() === target)?.id;
  }

  if (!holderId) {
    const createRes = await fetch(`${base}/holders`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({
        firstName: holder.firstName,
        lastName: holder.lastName,
        ...(holder.email ? { email: holder.email } : {}),
        enabled: true,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!createRes.ok) {
      throw new Error(`PDK holder create failed: ${createRes.status}: ${await createRes.text()}`);
    }
    holderId = ((await createRes.json()) as { id: string }).id;
  }

  if (addToGroup) {
    await addToAccessGroup(systemId, systemToken, holderId, groupName);
  }
  return holderId;
}

export async function virtualRead(
  systemToken: string,
  ids: { systemId: string; cloudNodeId: string; deviceId: string; holderId: string }
): Promise<{ ok: boolean; detail: string; status: number }> {
  const res = await fetch(
    `https://systems.pdk.io/${ids.systemId}/cloud-nodes/${ids.cloudNodeId}/devices/${ids.deviceId}/virtual-read`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${systemToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ holderId: ids.holderId }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }
  );
  if (res.status === 401) {
    systemTokenCache.delete(ids.systemId);
  }
  return { ok: res.ok, status: res.status, detail: res.ok ? "" : `${res.status}: ${await res.text()}` };
}
