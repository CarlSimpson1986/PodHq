// The checks staff see before opening a door for someone who's stuck, in
// the order Carl set (2026-12-20): booking time, the person's details,
// then where their phone is. The first two and having a recent location
// must pass. Being too far away is a warning, not a block: a phone can be
// wrong about where it is, so staff ring the member and decide.

export interface DoorCheck {
  label: string;
  state: "pass" | "warn" | "fail";
  detail: string;
}

export interface DoorCheckInput {
  now: number;
  status: string;
  slotStart: string;
  slotMinutes: number;
  accessComplete: boolean;
  checksLocation: boolean;
  radiusMetres: number | null;
  lastLocation: { at: string; distanceMetres: number } | null;
}

const BEFORE_MS = 5 * 60 * 1000;
const AFTER_MS = 5 * 60 * 1000;
// Older than this and they may have moved.
export const LOCATION_MAX_AGE_MS = 15 * 60 * 1000;

export function bookingEndsAt(slotStart: string, slotMinutes: number): number {
  return new Date(slotStart).getTime() + slotMinutes * 60 * 1000 + AFTER_MS;
}

function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} metres` : `${(metres / 1000).toFixed(1)} km`;
}

export function doorChecks(input: DoorCheckInput): { checks: DoorCheck[]; canOpen: boolean } {
  const start = new Date(input.slotStart).getTime();
  const checks: DoorCheck[] = [];

  if (input.status !== "booked") {
    checks.push({ label: "Booking", state: "fail", detail: "This booking isn't active." });
  } else if (input.now < start - BEFORE_MS) {
    checks.push({ label: "Booking", state: "fail", detail: "Too early. Doors open 5 minutes before the session." });
  } else if (input.now > bookingEndsAt(input.slotStart, input.slotMinutes)) {
    checks.push({ label: "Booking", state: "fail", detail: "This session has ended." });
  } else {
    checks.push({ label: "Booking", state: "pass", detail: "Booked for now." });
  }

  checks.push(
    input.accessComplete
      ? { label: "Member", state: "pass", detail: "Details and waiver complete." }
      : { label: "Member", state: "fail", detail: "Details or waiver not finished. They need to complete Access in the app first." }
  );

  if (!input.checksLocation) {
    checks.push({ label: "Location", state: "warn", detail: "This gym doesn't check location. Ring them to make sure they're there." });
  } else if (!input.lastLocation || input.now - new Date(input.lastLocation.at).getTime() > LOCATION_MAX_AGE_MS) {
    checks.push({
      label: "Location",
      state: "fail",
      detail: "No location in the last 15 minutes. Ask them to turn location on and tap unlock again, then refresh this page.",
    });
  } else {
    const { distanceMetres } = input.lastLocation;
    const inside = input.radiusMetres === null || distanceMetres <= input.radiusMetres;
    checks.push(
      inside
        ? { label: "Location", state: "pass", detail: `At the gym (${formatDistance(distanceMetres)} away).` }
        : {
            label: "Location",
            state: "warn",
            detail: `Their phone says ${formatDistance(distanceMetres)} away. Ring them to make sure they're at the door.`,
          }
    );
  }

  return { checks, canOpen: checks.every((c) => c.state !== "fail") };
}
