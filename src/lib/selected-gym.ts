import type { GymName } from "@/lib/data/types";

// The gym an admin last picked in GymSelect, so moving between pages keeps
// it (2026-12-18). Only a starting filter, never an authorisation check:
// the server reads it through getInitialGym, which ignores it for owners.
export const SELECTED_GYM_COOKIE = "podhq_selected_gym";

const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** The cookie string for a choice. Null ("All gyms") clears it. */
export function selectedGymCookie(gym: GymName | null, secure: boolean): string {
  const value = gym ? encodeURIComponent(gym) : "";
  const maxAge = gym ? MAX_AGE_SECONDS : 0;
  return `${SELECTED_GYM_COOKIE}=${value}; path=/; max-age=${maxAge}; samesite=lax${secure ? "; secure" : ""}`;
}

/** Browser only: remember the admin's choice for the next page they open. */
export function rememberSelectedGym(gym: GymName | null): void {
  document.cookie = selectedGymCookie(gym, window.location.protocol === "https:");
}
