import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { GymScope } from "@/lib/auth/gym-scope";
import { bookingEndsAt, doorChecks, type DoorCheck } from "@/lib/door-checks";
import { DEFAULT_ACCESS_GROUP } from "@/lib/pdk";
import { openPdkDoor } from "@/lib/pdk-open-door";
import { openKisiLock } from "@/lib/kisi-unlock";

export type Door = "entrance" | "room";

interface PdkConfig {
  systemId?: string;
  cloudNodeId?: string;
  deviceId?: string;
  entranceDeviceId?: string;
  accessGroup?: string;
}

interface BookingRow {
  id: number;
  gym: string;
  status: string;
  slot_start: string;
  member_id: number;
  pod_resources: {
    label: string;
    slot_duration_minutes: number;
    access_provider: string;
    kisi_lock_id: number | null;
    provider_config: PdkConfig | null;
    latitude: number | null;
    longitude: number | null;
    unlock_radius_meters: number | null;
  } | null;
  members: {
    name: string;
    mobile_number: string | null;
    gender: string | null;
    address_line1: string | null;
    address_city: string | null;
    address_postcode: string | null;
    waiver_signed_at: string | null;
    auth_user_id: string;
    pdk_holder_id: string | null;
  } | null;
}

export interface DoorHelpDetail {
  bookingId: number;
  memberId: number;
  memberName: string;
  mobile: string | null;
  gym: string;
  roomLabel: string;
  slotStart: string;
  doors: { door: Door; label: string }[];
  checks: DoorCheck[];
  canOpen: boolean;
  lastAttempt: { at: string; success: boolean; response: string | null } | null;
}

async function loadBooking(bookingId: number, scope: GymScope): Promise<BookingRow | null> {
  const { data, error } = await createAdminClient()
    .from("bookings")
    .select(
      "id, gym, status, slot_start, member_id, pod_resources(label, slot_duration_minutes, access_provider, kisi_lock_id, provider_config, latitude, longitude, unlock_radius_meters), members(name, mobile_number, gender, address_line1, address_city, address_postcode, waiver_signed_at, auth_user_id, pdk_holder_id)"
    )
    .eq("id", bookingId)
    .maybeSingle<BookingRow>();
  if (error) throw new Error(error.message);
  // By the booking's gym, not the member's: it's that gym's door.
  if (!data || (scope.role === "owner" && data.gym !== scope.gym)) return null;
  return data;
}

async function toDetail(booking: BookingRow): Promise<DoorHelpDetail | null> {
  const { pod_resources: room, members: member } = booking;
  if (!room || !member) return null;

  const admin = createAdminClient();
  const [last, located] = await Promise.all([
    admin
      .from("pod_access_events")
      .select("attempted_at, success, kisi_response")
      .eq("booking_id", booking.id)
      .order("attempted_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ attempted_at: string; success: boolean; kisi_response: string | null }>(),
    admin
      .from("pod_access_events")
      .select("attempted_at, distance_meters")
      .eq("booking_id", booking.id)
      .not("distance_meters", "is", null)
      .order("attempted_at", { ascending: false })
      .limit(1)
      .maybeSingle<{ attempted_at: string; distance_meters: number }>(),
  ]);
  if (last.error || located.error) throw new Error((last.error ?? located.error)!.message);

  const { checks, canOpen } = doorChecks({
    now: Date.now(),
    status: booking.status,
    slotStart: booking.slot_start,
    slotMinutes: room.slot_duration_minutes,
    // Same fields as podhq-client's isAccessComplete.
    accessComplete: Boolean(
      member.mobile_number &&
        member.gender &&
        member.address_line1 &&
        member.address_city &&
        member.address_postcode &&
        member.waiver_signed_at
    ),
    checksLocation: room.latitude !== null && room.longitude !== null,
    radiusMetres: room.unlock_radius_meters,
    lastLocation: located.data ? { at: located.data.attempted_at, distanceMetres: Number(located.data.distance_meters) } : null,
  });

  const hasEntrance = room.access_provider === "pdk" && Boolean(room.provider_config?.entranceDeviceId);
  return {
    bookingId: booking.id,
    memberId: booking.member_id,
    memberName: member.name,
    mobile: member.mobile_number,
    gym: booking.gym,
    roomLabel: room.label,
    slotStart: booking.slot_start,
    doors: [
      ...(hasEntrance ? [{ door: "entrance" as const, label: "Main door" }] : []),
      { door: "room" as const, label: room.label },
    ],
    checks,
    canOpen,
    lastAttempt: last.data
      ? { at: last.data.attempted_at, success: last.data.success, response: last.data.kisi_response }
      : null,
  };
}

/** Null when the booking doesn't exist or is at another owner's gym. */
export async function getDoorHelp(bookingId: number, scope: GymScope): Promise<DoorHelpDetail | null> {
  const booking = await loadBooking(bookingId, scope);
  return booking ? toDetail(booking) : null;
}

export type OpenDoorResult =
  | { status: "ok"; gym: string; memberId: number; doorLabel: string }
  | { status: "not_found" }
  | { status: "blocked"; message: string }
  // The checks have changed since staff last looked, or never all passed.
  | { status: "confirm"; message: string }
  | { status: "failed"; gym: string; memberId: number; doorLabel: string; message: string };

// "Didn't answer" and "said no" need different next steps: retrying only
// helps with the first.
function failureMessage(response: string): string {
  const refused = /\b4(?!08|29)\d\d\b/.test(response.slice(0, 60));
  return refused
    ? `The door system refused this member, so trying again won't help. Check they're enabled in it, or open the door there. (${response.slice(0, 200)})`
    : "The door system didn't answer. Try again, or open it in Kisi or PDK directly.";
}

/**
 * Opens a door for a stuck member. Every check is run again here, so an
 * old page or a hand-made request can't open a door the page wouldn't.
 * `confirmed`: staff have said the member is at the door, needed whenever
 * their location doesn't already show it.
 */
export async function openDoorForBooking(
  bookingId: number,
  door: Door,
  scope: GymScope,
  confirmed: boolean
): Promise<OpenDoorResult> {
  const booking = await loadBooking(bookingId, scope);
  const detail = booking && (await toDetail(booking));
  if (!booking || !detail) return { status: "not_found" };
  if (!detail.canOpen) {
    return { status: "blocked", message: detail.checks.find((c) => c.state === "fail")!.detail };
  }
  const unsure = detail.checks.find((c) => c.state === "warn");
  if (unsure && !confirmed) return { status: "confirm", message: unsure.detail };
  const chosen = detail.doors.find((d) => d.door === door);
  if (!chosen) return { status: "blocked", message: "This booking has no main door." };

  const admin = createAdminClient();
  const room = booking.pod_resources!;
  const member = booking.members!;
  let success = false;
  let response: string;

  if (room.access_provider === "pdk") {
    const config = room.provider_config;
    const deviceId = door === "entrance" ? config?.entranceDeviceId : config?.deviceId;
    if (!config?.systemId || !config.cloudNodeId || !deviceId) {
      return { status: "blocked", message: "This door isn't set up in PDK yet." };
    }
    // Without their email, linking could create a second PDK person, so a
    // failed lookup means using the saved link or not at all.
    const { data: auth, error: authError } = await admin.auth.admin.getUserById(member.auth_user_id);
    const email = authError ? null : (auth.user?.email ?? null);
    if (!email && !member.pdk_holder_id) {
      return { status: "blocked", message: "Couldn't look up this member's account. Try again." };
    }
    const [firstName, ...rest] = member.name.trim().split(/\s+/);
    const result = await openPdkDoor({
      systemId: config.systemId,
      cloudNodeId: config.cloudNodeId,
      deviceId,
      holderId: member.pdk_holder_id ?? undefined,
      newHolder: email
        ? { firstName: firstName || "Member", lastName: rest.join(" ") || "Member", email }
        : undefined,
      groupName: config.accessGroup?.trim() || DEFAULT_ACCESS_GROUP,
      expiresAt: new Date(bookingEndsAt(booking.slot_start, room.slot_duration_minutes)),
    });
    success = result.status === "ok";
    response = result.status === "ok" ? "200 OK (via podHQ/PDK)" : result.message;
    if (result.holderId && result.holderId !== member.pdk_holder_id) {
      await admin.from("members").update({ pdk_holder_id: result.holderId }).eq("id", booking.member_id);
    }
  } else {
    const key = process.env.KISI_API_KEY;
    if (!room.kisi_lock_id || !key) return { status: "blocked", message: "This door isn't set up in Kisi yet." };
    const result = await openKisiLock(room.kisi_lock_id, key);
    success = result.success;
    response = result.detail;
  }

  // Shown in App unlocks. "main door:" first, so it isn't counted as a visit.
  const { error } = await admin.from("pod_access_events").insert({
    booking_id: booking.id,
    member_id: booking.member_id,
    success,
    kisi_response: `${door === "entrance" ? "main door: " : ""}${response} (opened by staff)`,
  });
  if (error) console.error("[door-help] access event insert failed", { error: error.message });

  const opened = { gym: booking.gym, memberId: booking.member_id, doorLabel: chosen.label };
  return success ? { status: "ok", ...opened } : { status: "failed", ...opened, message: failureMessage(response) };
}
