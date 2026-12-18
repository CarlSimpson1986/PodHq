// Pure rules for turning app door unlocks into visits, for gyms with no
// GymFlow attendance feed (APP_ONLY_GYMS). No server-only import, so the
// Members page can share latestMembersMonth and the rules are testable.
import { APP_ONLY_GYMS, type GymName } from "@/lib/data/types";
import { londonToday } from "@/lib/challenges/dates";

export interface AppUnlock {
  memberId: number;
  name: string;
  attemptedAt: string;
}

/** Same shape as a GymFlow `attendance` row, so both feed the same figures. */
export interface AttendanceRow {
  gym: GymName;
  user_member_id: string;
  first_name: string;
  last_name: string;
  attendance: number;
  last_attended: string | null;
}

/**
 * One row per paying member with their visits from `startMonth` to
 * `endMonth` inclusive ("yyyy-MM"). A visit is a London calendar day with a
 * successful unlock, so opening two doors or coming back in counts once
 * (the same rule as the rewards visit card).
 */
export function unlocksToAttendance(
  gym: GymName,
  unlocks: AppUnlock[],
  payingMemberIds: ReadonlySet<number>,
  startMonth: string,
  endMonth: string
): AttendanceRow[] {
  const byMember = new Map<number, { name: string; days: Set<string>; last: string }>();
  for (const unlock of unlocks) {
    if (!payingMemberIds.has(unlock.memberId)) continue;
    const day = londonToday(new Date(unlock.attemptedAt));
    const month = day.slice(0, 7);
    if (month < startMonth || month > endMonth) continue;

    const entry = byMember.get(unlock.memberId) ?? { name: unlock.name, days: new Set<string>(), last: unlock.attemptedAt };
    entry.days.add(day);
    if (Date.parse(unlock.attemptedAt) > Date.parse(entry.last)) entry.last = unlock.attemptedAt;
    byMember.set(unlock.memberId, entry);
  }

  return [...byMember].map(([memberId, entry]) => ({
    gym,
    user_member_id: String(memberId),
    first_name: entry.name,
    last_name: "",
    attendance: entry.days.size,
    last_attended: entry.last,
  }));
}

/**
 * The newest month the Members page can show: this month for an app-only
 * gym (visits arrive live), otherwise last month (GymFlow's upload only
 * ever covers completed months, so "all gyms" stays there too).
 */
export function latestMembersMonth(gym: GymName | null, now: Date = new Date()): string {
  const offset = gym && APP_ONLY_GYMS.includes(gym) ? 0 : -1;
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return month.toISOString().slice(0, 7);
}
