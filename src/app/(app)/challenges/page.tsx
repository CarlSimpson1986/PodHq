import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { listChallenges } from "@/lib/data/challenges";
import { ChallengesView } from "@/components/challenges/challenges-view";

// Official challenges (Phase 1, 2026-12-05). Members join them in
// podhq-client; progress there is counted from real door unlocks.
export default async function ChallengesPage() {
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

  const challenges = await listChallenges(scope);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <ChallengesView role={scope.role} ownGym={scope.role === "owner" ? scope.gym : null} initialChallenges={challenges} />
    </div>
  );
}
