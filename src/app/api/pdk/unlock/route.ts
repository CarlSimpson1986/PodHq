import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "crypto";
import { DEFAULT_ACCESS_GROUP, type NewHolder } from "@/lib/pdk";
import { openPdkDoor } from "@/lib/pdk-open-door";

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

  // An existing holderId, plus newHolder details in case that link is
  // gone, or newHolder alone for a member who hasn't been linked yet — matched by email or created here on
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

  const result = await openPdkDoor({ systemId, cloudNodeId, deviceId, holderId: body.holderId, newHolder, groupName, expiresAt });
  return NextResponse.json(result, { status: result.status === "ok" ? 200 : result.httpStatus });
}
