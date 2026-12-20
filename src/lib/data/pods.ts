import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuthEvent } from "@/lib/audit";
import type { EquipmentType, GymName } from "./types";

export interface StaffActor {
  userId: string;
  email: string;
}

export interface PodMember {
  id: number;
  name: string;
}

export interface PodBooking {
  id: number;
  memberId: number;
  memberName: string;
  resourceId: number;
  slotStart: string;
  status: "booked" | "cancelled" | "completed" | "no_show";
}

// One row per bookable resource (a gym can have more than one — see
// pod_resources, 0038_pod_resources.sql). accessProvider/creditType are
// plain strings here, not a closed TS union yet — Milestone 1
// (Berkhamsted) never produces anything but 'kisi'/'pod', and widening
// this to a real union is Milestone 2's job once Brighton's 'pdk'/
// 'recovery' values actually exist.
export interface PodResource {
  id: number;
  gym: GymName;
  resourceKey: string;
  label: string;
  creditType: string;
  slotDurationMinutes: number;
  accessProvider: string;
  podCapacity: number;
  openHour: number;
  closeHour: number;
  // UK hours whose slots an off-peak credit can book (0130); empty if none.
  offPeakHours: number[];
  // Which pod_resources.equipment categories this pod actually has —
  // gates podhq-client's AI Coach exercise selection there (see
  // 0056_pod_resources_equipment.sql). Empty means unconfigured, which
  // podhq-client treats as unrestricted, not "no equipment."
  equipment: EquipmentType[];
}

export interface AccessEvent {
  id: number;
  memberId: number;
  memberName: string;
  memberHomeGym: string;
  resourceId: number | null;
  resourceLabel: string | null;
  attemptedAt: string;
  success: boolean;
  kisiResponse: string | null;
}

export interface MemberProfile {
  id: number;
  name: string;
  gym: GymName;
  mobileNumber: string | null;
  gender: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  addressCity: string | null;
  addressPostcode: string | null;
  waiverSignedName: string | null;
  waiverSignedAt: string | null;
  createdAt: string;
  creditBalance: number;
  // Recovery credits, or null when the member's gym has no recovery room.
  recoveryBalance: number | null;
  // Off-peak gym credits (0130), or null when the member's gym has no off-peak.
  offPeakBalance: number | null;
  foundingMember: boolean;
  earlyAccess: boolean;
  isTrainer: boolean;
}

export interface MemberBooking {
  id: number;
  slotStart: string;
  status: "booked" | "cancelled" | "completed" | "no_show";
}

/** Every bookable resource at a gym — empty array if none configured yet. Ordered by resource_key for a stable tab order. */
export async function getPodResourcesForGym(gym: GymName): Promise<PodResource[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pod_resources")
    .select(
      "id, gym, resource_key, label, credit_type, slot_duration_minutes, access_provider, pod_capacity, open_hour, close_hour, off_peak_hours, equipment"
    )
    .eq("gym", gym)
    .order("resource_key");

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    gym: row.gym as GymName,
    resourceKey: row.resource_key,
    label: row.label,
    creditType: row.credit_type,
    slotDurationMinutes: row.slot_duration_minutes,
    accessProvider: row.access_provider,
    podCapacity: row.pod_capacity,
    openHour: row.open_hour,
    closeHour: row.close_hour,
    offPeakHours: row.off_peak_hours ?? [],
    equipment: (row.equipment ?? []) as EquipmentType[],
  }));
}

export async function getPodResourceById(resourceId: number): Promise<PodResource | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("pod_resources")
    .select(
      "id, gym, resource_key, label, credit_type, slot_duration_minutes, access_provider, pod_capacity, open_hour, close_hour, off_peak_hours, equipment"
    )
    .eq("id", resourceId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    id: data.id,
    gym: data.gym as GymName,
    resourceKey: data.resource_key,
    label: data.label,
    creditType: data.credit_type,
    slotDurationMinutes: data.slot_duration_minutes,
    accessProvider: data.access_provider,
    podCapacity: data.pod_capacity,
    openHour: data.open_hour,
    closeHour: data.close_hour,
    offPeakHours: data.off_peak_hours ?? [],
    equipment: (data.equipment ?? []) as EquipmentType[],
  };
}

export async function updatePodResourceSettings(
  resourceId: number,
  gym: GymName,
  settings: { podCapacity: number; openHour: number; closeHour: number; equipment: EquipmentType[] }
): Promise<boolean> {
  const admin = createAdminClient();
  // gym re-checked here, not just trusted from the caller's own scope
  // resolution — same defensive shape as every other resource-scoped
  // write in this file (createManualBooking, cancelBookingAsStaff).
  const { data, error } = await admin
    .from("pod_resources")
    .update({
      pod_capacity: settings.podCapacity,
      open_hour: settings.openHour,
      close_hour: settings.closeHour,
      equipment: settings.equipment,
    })
    .eq("id", resourceId)
    .eq("gym", gym)
    .select("id")
    .maybeSingle();

  if (error) throw error;
  return !!data;
}

/** For the manual-booking member picker — small table at pilot scale, no pagination needed. */
export async function getMembersForGym(gym: GymName): Promise<PodMember[]> {
  const admin = createAdminClient();
  const { data, error } = await admin.from("members").select("id, name").eq("gym", gym).order("name");

  if (error) throw error;
  return data ?? [];
}

export async function getBookingsForGymAndDate(gym: GymName, date: Date): Promise<PodBooking[]> {
  const admin = createAdminClient();
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const { data, error } = await admin
    .from("bookings")
    .select("id, member_id, resource_id, slot_start, status, members(name)")
    .eq("gym", gym)
    .gte("slot_start", startOfDay.toISOString())
    .lt("slot_start", endOfDay.toISOString())
    .order("slot_start")
    .returns<
      { id: number; member_id: number; resource_id: number; slot_start: string; status: PodBooking["status"]; members: { name: string } | null }[]
    >();

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    memberId: row.member_id,
    memberName: row.members?.name ?? "Unknown member",
    resourceId: row.resource_id,
    slotStart: row.slot_start,
    status: row.status,
  }));
}

/**
 * Door-unlock attempts (success and blocked) for the "Access" log —
 * distinct from bookings: this is what actually happened at the door,
 * timestamped by attempted_at, not the booked slot_start.
 *
 * Filtered via bookings.gym (the event's own booking, joined via
 * booking_id), NOT members.gym — those could always diverge in theory,
 * but only became reachable with cross-gym PAYG booking (podhq-client,
 * 2026-08-26): before that, a member could only ever unlock a door at
 * their own gym, so the two filters were equivalent. Filtering on
 * members.gym here was found to be a real bug, not just imprecise —
 * it would have made a visiting member's real unlock at *this* gym's own
 * door invisible to this gym's own Access log, filtered out because
 * their home gym didn't match. members.gym is still fetched (as
 * memberHomeGym) so the UI can flag a visiting member, same as the
 * Calendar's slot detail panel (getSlotDetail above).
 */
export async function getAccessEventsForGym(gym: GymName, date: Date): Promise<AccessEvent[]> {
  const admin = createAdminClient();
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const { data, error } = await admin
    .from("pod_access_events")
    .select("id, member_id, attempted_at, success, kisi_response, members(name, gym), bookings!inner(resource_id, gym, pod_resources(label))")
    .eq("bookings.gym", gym)
    .gte("attempted_at", startOfDay.toISOString())
    .lt("attempted_at", endOfDay.toISOString())
    .order("attempted_at", { ascending: false })
    .returns<
      {
        id: number;
        member_id: number;
        attempted_at: string;
        success: boolean;
        kisi_response: string | null;
        members: { name: string; gym: string } | null;
        bookings: { resource_id: number; gym: string; pod_resources: { label: string } | null } | null;
      }[]
    >();

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    memberId: row.member_id,
    memberName: row.members?.name ?? "Unknown member",
    memberHomeGym: row.members?.gym ?? gym,
    resourceId: row.bookings?.resource_id ?? null,
    resourceLabel: row.bookings?.pod_resources?.label ?? null,
    attemptedAt: row.attempted_at,
    success: row.success,
    kisiResponse: row.kisi_response,
  }));
}

/**
 * A single member's profile for staff use (admin/owner), reached by
 * clicking their name in the Access log — separate identity space from
 * Revenue's sold_to customers (Stage 6's /members/customer page): this is
 * podhq-client's own `members` table (auth_user_id, pod bookings/credits),
 * not GymFlow's Revenue data.
 */
export async function getMemberProfile(memberId: number): Promise<MemberProfile | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("members")
    .select(
      "id, name, gym, mobile_number, gender, address_line1, address_line2, address_city, address_postcode, waiver_signed_name, waiver_signed_at, created_at, founding_member, early_access, is_trainer"
    )
    .eq("id", memberId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const { data: balance, error: balanceError } = await admin.rpc("get_credit_balance", { p_member_id: memberId });
  if (balanceError) throw balanceError;

  const { count: recoveryRooms, error: roomsError } = await admin
    .from("pod_resources")
    .select("id", { count: "exact", head: true })
    .eq("gym", data.gym)
    .eq("credit_type", "recovery");
  if (roomsError) throw roomsError;
  let recoveryBalance: number | null = null;
  if ((recoveryRooms ?? 0) > 0) {
    const { data: rb, error: rbError } = await admin.rpc("get_credit_balance", {
      p_member_id: memberId,
      p_credit_type: "recovery",
    });
    if (rbError) throw rbError;
    recoveryBalance = (rb as number) ?? 0;
  }

  const { data: offPeakRooms, error: offPeakRoomsError } = await admin
    .from("pod_resources")
    .select("id")
    .eq("gym", data.gym)
    .not("off_peak_hours", "is", null)
    .limit(1);
  if (offPeakRoomsError) throw offPeakRoomsError;
  // Also shown when a member from another gym holds some (they can buy
  // Croydon's off-peak session too).
  const { data: op, error: opError } = await admin.rpc("get_credit_balance", {
    p_member_id: memberId,
    p_credit_type: "pod_offpeak",
  });
  if (opError) throw opError;
  const offPeakHeld = (op as number) ?? 0;
  const offPeakBalance = (offPeakRooms ?? []).length > 0 || offPeakHeld !== 0 ? offPeakHeld : null;

  return {
    id: data.id,
    name: data.name,
    gym: data.gym as GymName,
    mobileNumber: data.mobile_number,
    gender: data.gender,
    addressLine1: data.address_line1,
    addressLine2: data.address_line2,
    addressCity: data.address_city,
    addressPostcode: data.address_postcode,
    waiverSignedName: data.waiver_signed_name,
    waiverSignedAt: data.waiver_signed_at,
    createdAt: data.created_at,
    foundingMember: data.founding_member,
    earlyAccess: data.early_access,
    isTrainer: data.is_trainer,
    creditBalance: (balance as number) ?? 0,
    recoveryBalance,
    offPeakBalance,
  };
}

export async function getBookingsForMember(memberId: number): Promise<MemberBooking[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("bookings")
    .select("id, slot_start, status")
    .eq("member_id", memberId)
    .order("slot_start", { ascending: false })
    .limit(50);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    slotStart: row.slot_start,
    status: row.status as MemberBooking["status"],
  }));
}

export type CreateManualBookingResult =
  | { status: "ok"; bookingId: number }
  | { status: "insufficient_credits" }
  | { status: "slot_full" }
  | { status: "not_found" }
  | { status: "error"; message: string };

export async function createManualBooking(
  gym: GymName,
  resourceId: number,
  memberId: number,
  slotStartIso: string
): Promise<CreateManualBookingResult> {
  const admin = createAdminClient();

  // Same ownership check as grantCreditToMember/cancelBookingAsStaff — the
  // member's real gym is looked up server-side rather than trusting the
  // caller's memberId to already belong to the gym they're booking for.
  // resourceId's own gym is checked too — a resourceId from a different
  // gym than the caller's selected gym must be rejected here, since
  // create_booking() itself derives gym from the resource and has no way
  // to know the caller's intended gym was different.
  const [memberResult, resourceResult] = await Promise.all([
    admin.from("members").select("id, gym").eq("id", memberId).maybeSingle(),
    admin.from("pod_resources").select("id, gym").eq("id", resourceId).maybeSingle(),
  ]);

  if (memberResult.error) throw memberResult.error;
  if (resourceResult.error) throw resourceResult.error;
  if (!memberResult.data || memberResult.data.gym !== gym) return { status: "not_found" };
  if (!resourceResult.data || resourceResult.data.gym !== gym) return { status: "not_found" };

  const { data, error } = await admin.rpc("create_booking", {
    p_member_id: memberId,
    p_resource_id: resourceId,
    p_slot_start: slotStartIso,
  });

  if (error) {
    if (error.message.includes("insufficient_credits")) return { status: "insufficient_credits" };
    if (error.message.includes("slot_full")) return { status: "slot_full" };
    return { status: "error", message: error.message };
  }

  return { status: "ok", bookingId: data as number };
}

/** For the Calendar grid — one query covering the whole visible range (week/day), bucketed into per-slot counts client-side rather than one query per cell. */
export async function getBookingsForGymAndRange(gym: GymName, start: Date, endExclusive: Date): Promise<PodBooking[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("bookings")
    .select("id, member_id, resource_id, slot_start, status, members(name)")
    .eq("gym", gym)
    .eq("status", "booked")
    .gte("slot_start", start.toISOString())
    .lt("slot_start", endExclusive.toISOString())
    .order("slot_start")
    .returns<
      { id: number; member_id: number; resource_id: number; slot_start: string; status: PodBooking["status"]; members: { name: string } | null }[]
    >();

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    memberId: row.member_id,
    memberName: row.members?.name ?? "Unknown member",
    resourceId: row.resource_id,
    slotStart: row.slot_start,
    status: row.status,
  }));
}

export interface WaitlistCount {
  resourceId: number;
  slotStart: string;
  count: number;
}

/** Same one-query-per-range-load shape as getBookingsForGymAndRange, so the Calendar grid can show a waiting count per slot without a click-through. Keyed by resourceId+slotStart — two resources sharing a slot_start must not merge counts. */
export async function getWaitlistCountsForGymAndRange(gym: GymName, start: Date, endExclusive: Date): Promise<WaitlistCount[]> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("waitlist_entries")
    .select("resource_id, slot_start")
    .eq("gym", gym)
    .eq("status", "waiting")
    .gte("slot_start", start.toISOString())
    .lt("slot_start", endExclusive.toISOString())
    .returns<{ resource_id: number; slot_start: string }[]>();

  if (error) throw error;

  const counts = new Map<string, { resourceId: number; slotStart: string; count: number }>();
  for (const row of data ?? []) {
    const key = `${row.resource_id}|${row.slot_start}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { resourceId: row.resource_id, slotStart: row.slot_start, count: 1 });
    }
  }
  return Array.from(counts.values());
}

export interface SlotBookingEntry {
  bookingId: number;
  memberId: number;
  memberName: string;
  memberHomeGym: string;
  status: PodBooking["status"];
}

export interface SlotWaitlistEntry {
  memberId: number;
  memberName: string;
  memberHomeGym: string;
}

export interface SlotDetail {
  bookings: SlotBookingEntry[];
  waitlist: SlotWaitlistEntry[];
}

/**
 * Powers the Calendar's click-a-slot panel: who's booked (any status, so
 * a cancelled row is still visible for context) and who's waiting, for
 * one exact resource+slot. gym is required and filtered on directly
 * (bookings/waitlist_entries both still carry their own gym column) —
 * without it, a resourceId belonging to a *different* gym than the
 * caller's resolved scope would leak that gym's slot detail, since
 * resourceId alone carries no ownership check back to the caller's own
 * gym scope.
 *
 * memberHomeGym (members.gym, not the booking's own gym) lets the UI flag
 * a visiting member — cross-gym PAYG booking (podhq-client, 2026-08-26)
 * means a booking's gym and its member's home gym can now genuinely
 * differ, which staff have no other way to notice here.
 */
export async function getSlotDetail(gym: GymName, resourceId: number, slotStartIso: string): Promise<SlotDetail> {
  const admin = createAdminClient();

  const [bookingsResult, waitlistResult] = await Promise.all([
    admin
      .from("bookings")
      .select("id, member_id, status, members(name, gym)")
      .eq("gym", gym)
      .eq("resource_id", resourceId)
      .eq("slot_start", slotStartIso)
      .returns<
        { id: number; member_id: number; status: PodBooking["status"]; members: { name: string; gym: string } | null }[]
      >(),
    admin
      .from("waitlist_entries")
      .select("member_id, members(name, gym)")
      .eq("gym", gym)
      .eq("resource_id", resourceId)
      .eq("slot_start", slotStartIso)
      .eq("status", "waiting")
      .returns<{ member_id: number; members: { name: string; gym: string } | null }[]>(),
  ]);

  if (bookingsResult.error) throw bookingsResult.error;
  if (waitlistResult.error) throw waitlistResult.error;

  return {
    bookings: (bookingsResult.data ?? []).map((row) => ({
      bookingId: row.id,
      memberId: row.member_id,
      memberName: row.members?.name ?? "Unknown member",
      memberHomeGym: row.members?.gym ?? gym,
      status: row.status,
    })),
    waitlist: (waitlistResult.data ?? []).map((row) => ({
      memberId: row.member_id,
      memberName: row.members?.name ?? "Unknown member",
      memberHomeGym: row.members?.gym ?? gym,
    })),
  };
}

export type GrantCreditResult =
  | { status: "ok"; newBalance: number }
  | { status: "not_found" }
  | { status: "error"; message: string };

/**
 * Staff comp/correction from the member profile page — e.g. a member paid
 * outside Stripe, or a booking issue needs manually resolving. Uses the
 * same 'manual_grant' reason the create_booking()/cancel_booking() RPCs
 * already write for their own credit/refund rows (0009_pod_booking.sql),
 * just via a direct insert since there's no RPC-level invariant to
 * enforce here beyond the ledger being append-only. The member's real gym
 * is looked up server-side (never trusts a client-supplied gym for the
 * member itself), matching cancelBookingAsStaff's ownership-check pattern.
 * creditType defaults to 'pod' — Milestone 1 never grants anything else;
 * Brighton's Recovery-credit grants pass it explicitly once that exists.
 */
export async function grantCreditToMember(
  gym: GymName,
  memberId: number,
  amount: number,
  actor: StaffActor,
  catalogItemId?: string,
  creditType = "pod"
): Promise<GrantCreditResult> {
  const admin = createAdminClient();
  const { data: member, error: lookupError } = await admin
    .from("members")
    .select("id, gym")
    .eq("id", memberId)
    .maybeSingle();

  if (lookupError) throw lookupError;
  if (!member || member.gym !== gym) return { status: "not_found" };

  const { error: insertError } = await admin
    .from("credits")
    .insert({ member_id: memberId, amount, reason: "manual_grant", catalog_item_id: catalogItemId ?? null, credit_type: creditType });
  if (insertError) return { status: "error", message: insertError.message };

  const { data: balance, error: balanceError } = await admin.rpc("get_credit_balance", {
    p_member_id: memberId,
    p_credit_type: creditType,
  });
  if (balanceError) throw balanceError;

  // Found in the 2026-08-16 OWASP audit: this is a real money-adjacent
  // action (free credits bypassing Stripe entirely) with no prior record of
  // which staff account performed it. auth_events.detail carries the target
  // since members aren't Supabase Auth accounts themselves.
  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_credit_grant",
    detail: JSON.stringify({ gym, memberId, amount, creditType }),
  });

  return { status: "ok", newBalance: (balance as number) ?? 0 };
}

export type RemoveCreditResult =
  | { status: "ok"; newBalance: number }
  | { status: "not_found" }
  | { status: "not_enough"; balance: number }
  | { status: "error"; message: string };

/**
 * Takes credits back off a member (a mistaken grant, or tidying up after a
 * test). A negative 'manual_grant' row, so the ledger stays append-only and
 * nothing that counts sales or rewards sees it. Never takes the balance
 * below zero, and never refunds money: that's the Payments section.
 */
export async function removeCreditFromMember(
  gym: GymName,
  memberId: number,
  amount: number,
  actor: StaffActor,
  creditType = "pod"
): Promise<RemoveCreditResult> {
  const admin = createAdminClient();
  const { data: member, error: lookupError } = await admin.from("members").select("id, gym").eq("id", memberId).maybeSingle();
  if (lookupError) throw lookupError;
  if (!member || member.gym !== gym) return { status: "not_found" };

  const { data: before, error: balanceError } = await admin.rpc("get_credit_balance", {
    p_member_id: memberId,
    p_credit_type: creditType,
  });
  if (balanceError) throw balanceError;
  const balance = (before as number) ?? 0;
  if (amount > balance) return { status: "not_enough", balance };

  const { error: insertError } = await admin
    .from("credits")
    .insert({ member_id: memberId, amount: -amount, reason: "manual_grant", credit_type: creditType });
  if (insertError) return { status: "error", message: insertError.message };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_credit_remove",
    detail: JSON.stringify({ gym, memberId, amount, creditType }),
  });

  return { status: "ok", newBalance: balance - amount };
}

export type SetFoundingMemberResult = { status: "ok" } | { status: "not_found" } | { status: "error"; message: string };

/**
 * Hove's Founding Member offer — staff-granted only, never automatic on a
 * purchase (see 0043_founding_member.sql's own comment: Combo Silver stays
 * a normal purchasable tier after the founding window closes too, so
 * buying it can't be what triggers this). Revocation on membership
 * cancellation happens separately, in the Stripe webhook (podhq-client),
 * matching this project's existing pattern of Stripe-driven state changes
 * always being written from the webhook, not the cancel-request route.
 */
export async function setFoundingMember(gym: GymName, memberId: number, foundingMember: boolean, actor: StaffActor): Promise<SetFoundingMemberResult> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("members")
    .update({ founding_member: foundingMember })
    .eq("id", memberId)
    .eq("gym", gym)
    .select("id")
    .maybeSingle();

  if (error) return { status: "error", message: error.message };
  if (!data) return { status: "not_found" };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_founding_member_set",
    detail: JSON.stringify({ gym, memberId, foundingMember }),
  });

  return { status: "ok" };
}

export type SetEarlyAccessResult = { status: "ok" } | { status: "not_found" } | { status: "error"; message: string };

/**
 * Lets one member book and waitlist at a gym that is still "opening soon"
 * in podhq-client (OPENING_SOON_GYMS), e.g. the owner testing before
 * launch. Staff-granted only; see 0113_member_early_access.sql.
 */
export async function setEarlyAccess(gym: GymName, memberId: number, earlyAccess: boolean, actor: StaffActor): Promise<SetEarlyAccessResult> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("members")
    .update({ early_access: earlyAccess })
    .eq("id", memberId)
    .eq("gym", gym)
    .select("id")
    .maybeSingle();

  if (error) return { status: "error", message: error.message };
  if (!data) return { status: "not_found" };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_early_access_set",
    detail: JSON.stringify({ gym, memberId, earlyAccess }),
  });

  return { status: "ok" };
}

export type SetTrainerResult = { status: "ok" } | { status: "not_found" } | { status: "error"; message: string };

/**
 * Marks a member as a personal trainer, so podhq-client shows and sells
 * them PT packs (catalog_items.trainer_only). Staff-granted only, once
 * their insurance has been checked; see 0128_trainer_only_packs.sql.
 */
export async function setTrainer(gym: GymName, memberId: number, isTrainer: boolean, actor: StaffActor): Promise<SetTrainerResult> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("members")
    .update({ is_trainer: isTrainer })
    .eq("id", memberId)
    .eq("gym", gym)
    .select("id")
    .maybeSingle();

  if (error) return { status: "error", message: error.message };
  if (!data) return { status: "not_found" };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_trainer_set",
    detail: JSON.stringify({ gym, memberId, isTrainer }),
  });

  return { status: "ok" };
}

export type DeleteMemberResult = { status: "ok" } | { status: "not_found" } | { status: "error"; message: string };

/**
 * Deletes a member and everything that references them — every dependent
 * table this needed was hand-discovered via repeated FK-violation errors
 * doing this by hand in the SQL editor (see 0097_delete_member_cascade_function.sql
 * for the full list). The DB function handles every public-schema row;
 * the auth.users row is deleted separately here via the Admin API, which
 * also cleans up sessions/identities that a raw SQL delete wouldn't touch.
 */
export async function deleteMemberAccount(gym: GymName, memberId: number, actor: StaffActor): Promise<DeleteMemberResult> {
  const admin = createAdminClient();
  const { data: member, error: lookupError } = await admin
    .from("members")
    .select("id, auth_user_id")
    .eq("id", memberId)
    .eq("gym", gym)
    .maybeSingle();

  if (lookupError) return { status: "error", message: lookupError.message };
  if (!member) return { status: "not_found" };

  const { error: cascadeError } = await admin.rpc("delete_member_cascade", { p_member_id: memberId });
  if (cascadeError) return { status: "error", message: cascadeError.message };

  const { error: authDeleteError } = await admin.auth.admin.deleteUser(member.auth_user_id);
  if (authDeleteError) return { status: "error", message: authDeleteError.message };

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "staff_member_deleted",
    detail: JSON.stringify({ gym, memberId }),
  });

  return { status: "ok" };
}

export type CancelBookingResult =
  | { status: "ok"; refunded: boolean }
  | { status: "not_found" }
  | { status: "already_cancelled" }
  | { status: "error"; message: string };

/**
 * Staff-initiated cancellation from the Calendar's slot panel — reuses the
 * same cancel_booking() RPC and 3-hour refund/forfeit policy as the
 * member-facing Cancel button in podhq-client, rather than inventing a
 * separate staff policy. The booking's own member_id is looked up
 * server-side (never trusts a client-supplied id), which also doubles as
 * cancel_booking()'s ownership check.
 */
export async function cancelBookingAsStaff(gym: GymName, bookingId: number): Promise<CancelBookingResult> {
  const admin = createAdminClient();
  const { data: booking, error: lookupError } = await admin
    .from("bookings")
    .select("member_id, gym")
    .eq("id", bookingId)
    .maybeSingle();

  if (lookupError) throw lookupError;
  if (!booking || booking.gym !== gym) return { status: "not_found" };

  const { data, error } = await admin.rpc("cancel_booking", {
    p_member_id: booking.member_id,
    p_booking_id: bookingId,
  });

  if (error) {
    if (error.message.includes("booking_not_found")) return { status: "not_found" };
    if (error.message.includes("already_cancelled")) return { status: "already_cancelled" };
    return { status: "error", message: error.message };
  }

  return { status: "ok", refunded: data as boolean };
}
