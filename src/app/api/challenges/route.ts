import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { checkRateLimit } from "@/lib/rate-limit";
import { listChallenges, createChallenge, type Challenge } from "@/lib/data/challenges";
import { createChallengeSchema } from "@/lib/validation/challenges";

type ListResponse = { status: "ok"; challenges: Challenge[] } | { status: "error"; message: string };
type CreateResponse = { status: "ok" } | { status: "error"; message: string };

// Official challenges (Phase 1). Owner: their own gym only, plus
// network-wide ones read-only. Admin: any gym, or network-wide.
export async function GET(): Promise<NextResponse<ListResponse>> {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/challenges");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json({ status: "error", message: "No gym or role is assigned to this account." }, { status: 403 });
    }
    const challenges = await listChallenges(scope);
    return NextResponse.json({ status: "ok", challenges });
  } catch (err) {
    console.error("[api/challenges GET]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not load challenges." }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse<CreateResponse>> {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/challenges");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json({ status: "error", message: "No gym or role is assigned to this account." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createChallengeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }

    // An owner always creates for their own gym, whatever the client sent.
    const gym = scope.role === "owner" ? scope.gym : parsed.data.gym;
    await createChallenge({ ...parsed.data, gym }, user.id);
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/challenges POST]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not create this challenge." }, { status: 500 });
  }
}
