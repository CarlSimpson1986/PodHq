import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { getInitialGym } from "@/lib/auth/initial-gym";
import { resolveGym } from "@/lib/auth/resolve-gym";
import { getTrialMembers } from "@/lib/data/trials";
import { TrialsView } from "@/components/trials/trials-view";

export default async function TrialsPage({ searchParams }: { searchParams: Promise<{ gym?: string }> }) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-danger">Not signed in.</p>
      </main>
    );
  }

  const scope = await getGymScope(user.id);
  if (!scope) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4 text-center">
        <p className="text-sm text-danger">No gym or role is assigned to this account. Contact your admin.</p>
      </main>
    );
  }

  // Owners only ever see their own gym, whatever the URL says. With no gym
  // in the URL, admin opens on the gym they last picked.
  const requested = (await searchParams).gym;
  const gym = resolveGym(scope, requested) ?? (await getInitialGym(scope));

  const members = await getTrialMembers(gym);
  const rows = members.map(({ id, name, gym: memberGym, status, trialStartedAt, trialExpiresAt }) => ({
    id,
    name,
    gym: memberGym,
    status,
    trialStartedAt,
    trialExpiresAt,
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <TrialsView role={scope.role} gym={gym} rows={rows} />
    </div>
  );
}
