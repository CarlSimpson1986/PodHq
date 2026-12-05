// Pure date helpers for challenges (no server-only import, so they're
// unit-testable). Challenge dates are plain calendar dates in
// Europe/London, stored as "YYYY-MM-DD" strings.

export type ChallengeStatus = "upcoming" | "active" | "finished";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isIsoDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Days from `start` to `end`, counting both ends ("2026-01-01" to "2026-01-31" = 31). */
export function daysInclusive(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / MS_PER_DAY) + 1;
}

/** Today's calendar date in Europe/London as "YYYY-MM-DD" (en-CA formats dates that way). */
export function londonToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Ended early by staff counts as finished, whatever the dates say. */
export function challengeStatus(startsOn: string, endsOn: string, endedAt: string | null, today: string): ChallengeStatus {
  if (endedAt) return "finished";
  if (today < startsOn) return "upcoming";
  if (today > endsOn) return "finished";
  return "active";
}
