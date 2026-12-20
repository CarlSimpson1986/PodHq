import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createStepTimer } from "@/lib/step-timer";
import { addToAccessGroup, ensureAccessHolder, getSystemToken, holderExists, virtualRead, type NewHolder } from "@/lib/pdk";

const RELINK_BEFORE_MS = 10 * 1000;

export interface OpenPdkDoorInput {
  systemId: string;
  cloudNodeId: string;
  deviceId: string;
  holderId?: string;
  newHolder?: NewHolder;
  groupName: string;
  // When the member comes back out of the access group (0107).
  expiresAt: Date;
}

export type OpenPdkDoorResult =
  | { status: "ok"; holderId: string; healedBySecondTry: boolean; relinked: boolean; timings: Record<string, number> }
  | { status: "error"; httpStatus: number; message: string; holderId?: string; relinked: boolean; timings: Record<string, number> };

// Opens one PDK door for one member, repairing their link, group and token
// on the way. Shared by the app's own unlock (/api/pdk/unlock) and the
// staff "open door" page. Callers must have checked the booking first.
export async function openPdkDoor(input: OpenPdkDoorInput): Promise<OpenPdkDoorResult> {
  const { systemId, cloudNodeId, deviceId, newHolder, groupName, expiresAt } = input;

  // Per-step durations (ms), returned in every response below so
  // podhq-client can store them with the unlock (pod_access_events.timings_ms,
  // 0117). "token" near 0 means the cached PDK token was reused.
  const timer = createStepTimer();
  const timings = timer.timings;
  const startedAt = Date.now();

  const admin = createAdminClient();
  const { data: mapping, error: mappingError } = await timer.time("mapping", async () =>
    admin.from("gym_pdk_mapping").select("app_manages_access_group").eq("system_id", systemId).maybeSingle()
  );
  if (mappingError) {
    return { status: "error", httpStatus: 500, message: "Could not look up PDK system.", relinked: false, timings };
  }
  // Our app owns the group here (Hove), so it adds before every unlock and
  // the expire-access cron takes them out after. Elsewhere (Fairford Leys)
  // GymFlow owns the group's membership — unchanged behaviour.
  const appManagesGroup = mapping?.app_manages_access_group === true;

  let holderId = input.holderId;
  let healedBySecondTry = false;
  let relinked = false;

  async function link(systemToken: string, holder: NewHolder): Promise<string> {
    return timer.time("holder", () =>
      ensureAccessHolder(systemId, systemToken, holder, { addToGroup: !appManagesGroup, groupName })
    );
  }

  // Puts the holder in the room's group where our app owns it, then opens
  // the door, with one retry.
  async function openDoor(id: string, justLinked: boolean) {
    const systemToken = await timer.time("token", () => getSystemToken(systemId));
    let inGroup = justLinked;

    if (appManagesGroup) {
      // Recorded before the add, so a member is never in the group without
      // a removal time on record.
      const { error: grantError } = await timer.time("grant", async () =>
        admin.rpc("upsert_pdk_access_grant", {
          p_system_id: systemId,
          p_holder_id: id,
          p_expires_at: expiresAt.toISOString(),
        })
      );
      if (grantError) {
        throw new Error(`Could not record access grant: ${grantError.message}`);
      }
      await timer.time("group", () => addToAccessGroup(systemId, systemToken, id, groupName));
      inGroup = true;
    }

    const ids = { systemId: systemId, cloudNodeId: cloudNodeId, deviceId: deviceId, holderId: id };
    const first = await timer.time("open", () => virtualRead(systemToken, ids));
    if (first.ok) return first;

    // Either a just-linked holder's group membership hasn't reached
    // PDK's access evaluation yet, or an already-linked holder was
    // taken out of the access group (GymFlow manages it too) — re-add
    // (a no-op if already there) and retry once. The 2s wait is
    // unverified live as of writing.
    // Re-fetched: a 401 drops the cached token (see virtualRead), so
    // this gets a fresh one instead of retrying with the stale one.
    const retryToken = await timer.time("retry_token", () => getSystemToken(systemId));
    if (!inGroup) {
      await timer.time("retry_group", () => addToAccessGroup(systemId, retryToken, id, groupName));
    }
    await timer.time("retry_wait", () => new Promise((resolve) => setTimeout(resolve, 2000)));
    const second = await timer.time("retry_open", () => virtualRead(retryToken, ids));
    // Only a server error on the first try says anything about the door's
    // health. A 4xx is the group or token settling, which is normal.
    healedBySecondTry = second.ok && first.status >= 500;
    return second;
  }

  // True when the saved holder no longer exists in PDK and there's still
  // time to make a new link before podhq-client gives up at 25s.
  async function savedLinkIsGone(): Promise<boolean> {
    if (!input.holderId || !newHolder?.firstName || Date.now() - startedAt > RELINK_BEFORE_MS) return false;
    const systemToken = await getSystemToken(systemId);
    return !(await timer.time("holder_check", () => holderExists(systemId, systemToken, input.holderId!)));
  }

  try {
    const justLinked = !holderId;
    if (!holderId) {
      holderId = await link(await timer.time("token", () => getSystemToken(systemId)), newHolder!);
    }

    let result: Awaited<ReturnType<typeof openDoor>>;
    try {
      result = await openDoor(holderId, justLinked);
      if (!result.ok && (await savedLinkIsGone())) throw new Error(result.detail);
    } catch (err) {
      if (!(await savedLinkIsGone())) throw err;
      holderId = await link(await getSystemToken(systemId), newHolder!);
      relinked = true;
      result = await openDoor(holderId, true);
    }

    if (!result.ok) {
      return { status: "error", httpStatus: 502, message: result.detail, holderId, relinked, timings };
    }
    return { status: "ok", holderId, healedBySecondTry, relinked, timings };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return {
        status: "error",
        httpStatus: 502,
        message: timedOut ? "PDK request timed out." : err instanceof Error ? err.message : "PDK request failed.",
        // Returned even on failure — if the holder was created before a
        // later step failed, podhq-client still saves it rather than
        // creating a duplicate on the member's retry.
        holderId,
        relinked,
        timings,
    };
  }
}
