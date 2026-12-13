import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createStepTimer } from "@/lib/step-timer";
import { addToAccessGroup, DEFAULT_ACCESS_GROUP, ensureAccessHolder, getSystemToken, virtualRead, type NewHolder } from "@/lib/pdk";

// Used when podhq-client doesn't send accessUntil (an older client build):
// long enough to cover any slot plus its grace period, still time-limited.
const DEFAULT_GRANT_MS = 90 * 60 * 1000;

// Internal server-to-server endpoint, called by podhq-client's own
// unlock route — not by any browser. PDK's client_id/client_secret live
// only in podHQ (see this session's own design discussion: centralizing
// third-party credentials in one app rather than duplicating them), so
// podhq-client proxies the actual PDK call through here instead of
// holding its own copy. Authenticated via a shared secret (PDK_PROXY_SECRET,
// known to both apps), not a user session — there is no podHQ session on
// a request from another app's server.
export async function POST(request: NextRequest) {
  const proxySecret = process.env.PDK_PROXY_SECRET;
  if (!proxySecret) {
    return NextResponse.json({ status: "error", message: "Proxy not configured." }, { status: 500 });
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const provided = authHeader.replace(/^Bearer\s+/i, "");
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(proxySecret);
  const authorized =
    providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer);

  if (!authorized) {
    return NextResponse.json({ status: "error", message: "Unauthorized." }, { status: 401 });
  }

  let body: {
    systemId?: string;
    cloudNodeId?: string;
    deviceId?: string;
    holderId?: string;
    newHolder?: NewHolder;
    // End of the booking's unlock window (ISO) — when the member comes
    // back out of the access group at app-managed gyms (0107).
    accessUntil?: string;
    // The room's PDK group (pod_resources.provider_config.accessGroup,
    // 0114) — Hove's Gym and Recovery rooms each have their own. Omitted
    // by older client builds and rooms without one: "Booking Access".
    accessGroup?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "error", message: "Invalid request." }, { status: 400 });
  }

  // Either an existing holderId, or newHolder details for a member who
  // hasn't been linked to PDK yet — matched by email or created here on
  // their first unlock (see ensureAccessHolder), and the ID returned so
  // podhq-client can save it to members.pdk_holder_id.
  const { systemId, cloudNodeId, deviceId, newHolder } = body;
  if (!systemId || !cloudNodeId || !deviceId || (!body.holderId && !newHolder?.firstName)) {
    return NextResponse.json({ status: "error", message: "Missing required fields." }, { status: 400 });
  }

  const groupName =
    typeof body.accessGroup === "string" && body.accessGroup.trim() && body.accessGroup.length <= 100
      ? body.accessGroup.trim()
      : DEFAULT_ACCESS_GROUP;

  const accessUntilMs = body.accessUntil ? Date.parse(body.accessUntil) : NaN;
  const expiresAt = new Date(Number.isNaN(accessUntilMs) ? Date.now() + DEFAULT_GRANT_MS : accessUntilMs);

  // Per-step durations (ms), returned in every response below so
  // podhq-client can store them with the unlock (pod_access_events.timings_ms,
  // 0117). "token" near 0 means the cached PDK token was reused.
  const timer = createStepTimer();
  const timings = timer.timings;

  const admin = createAdminClient();
  const { data: mapping, error: mappingError } = await timer.time("mapping", async () =>
    admin.from("gym_pdk_mapping").select("app_manages_access_group").eq("system_id", systemId).maybeSingle()
  );
  if (mappingError) {
    return NextResponse.json({ status: "error", message: "Could not look up PDK system.", timings }, { status: 500 });
  }
  // Our app owns the group here (Hove), so it adds before every unlock and
  // the expire-access cron takes them out after. Elsewhere (Fairford Leys)
  // GymFlow owns the group's membership — unchanged behaviour.
  const appManagesGroup = mapping?.app_manages_access_group === true;

  let holderId = body.holderId;
  try {
    const systemToken = await timer.time("token", () => getSystemToken(systemId));

    let linked = false;
    if (!holderId && newHolder) {
      holderId = await timer.time("holder", () =>
        ensureAccessHolder(systemId, systemToken, newHolder, { addToGroup: !appManagesGroup, groupName })
      );
      linked = true;
    }

    if (appManagesGroup) {
      // Recorded before the add, so a member is never in the group without
      // a removal time on record.
      const { error: grantError } = await timer.time("grant", async () =>
        admin.rpc("upsert_pdk_access_grant", {
          p_system_id: systemId,
          p_holder_id: holderId!,
          p_expires_at: expiresAt.toISOString(),
        })
      );
      if (grantError) {
        throw new Error(`Could not record access grant: ${grantError.message}`);
      }
      await timer.time("group", () => addToAccessGroup(systemId, systemToken, holderId!, groupName));
      linked = true;
    }

    const ids = { systemId, cloudNodeId, deviceId, holderId: holderId! };
    let result = await timer.time("open", () => virtualRead(systemToken, ids));
    if (!result.ok) {
      // Either a just-linked holder's group membership hasn't reached
      // PDK's access evaluation yet, or an already-linked holder was
      // taken out of the access group (GymFlow manages it too) — re-add
      // (a no-op if already there) and retry once. The 2s wait is
      // unverified live as of writing.
      // Re-fetched: a 401 drops the cached token (see virtualRead), so
      // this gets a fresh one instead of retrying with the stale one.
      const retryToken = await timer.time("retry_token", () => getSystemToken(systemId));
      if (!linked) {
        await timer.time("retry_group", () => addToAccessGroup(systemId, retryToken, holderId!, groupName));
      }
      await timer.time("retry_wait", () => new Promise((resolve) => setTimeout(resolve, 2000)));
      result = await timer.time("retry_open", () => virtualRead(retryToken, ids));
    }

    if (!result.ok) {
      return NextResponse.json({ status: "error", message: result.detail, holderId, timings }, { status: 502 });
    }
    return NextResponse.json({ status: "ok", holderId, timings });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return NextResponse.json(
      {
        status: "error",
        message: timedOut ? "PDK request timed out." : err instanceof Error ? err.message : "PDK request failed.",
        // Returned even on failure — if the holder was created before a
        // later step failed, podhq-client still saves it rather than
        // creating a duplicate on the member's retry.
        holderId,
        timings,
      },
      { status: 502 }
    );
  }
}
