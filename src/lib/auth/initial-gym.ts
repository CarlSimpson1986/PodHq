import "server-only";
import { cookies } from "next/headers";
import { resolveGym } from "@/lib/auth/resolve-gym";
import { SELECTED_GYM_COOKIE } from "@/lib/selected-gym";
import type { GymScope } from "@/lib/auth/gym-scope";
import type { GymName } from "@/lib/data/types";

/**
 * The gym a page opens on: an owner's own gym always, or the admin's last
 * GymSelect choice (null = "All gyms"). Goes through resolveGym, so an
 * edited cookie can't move an owner or name a gym that doesn't exist.
 */
export async function getInitialGym(scope: GymScope): Promise<GymName | null> {
  return resolveGym(scope, (await cookies()).get(SELECTED_GYM_COOKIE)?.value);
}
