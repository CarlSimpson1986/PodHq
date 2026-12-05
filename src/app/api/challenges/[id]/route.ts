import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { checkRateLimit } from "@/lib/rate-limit";
import { updateChallenge, endChallenge, type UpdateChallengeResult } from "@/lib/data/challenges";
import { updateChallengeSchema, endChallengeSchema } from "@/lib/validation/challenges";

type PatchResponse = { status: "ok" } | { status: "error"; message: string };

const RESULT_ERRORS: Record<Exclude<UpdateChallengeResult, "ok">, { message: string; status: number }> = {
  not_found: { message: "Challenge not found.", status: 404 },
  forbidden: { message: "You can only manage your own gym's challenges.", status: 403 },
  locked: { message: "The dates and target can't change once a challenge has started.", status: 409 },
};

// PATCH { end: true } ends it early; otherwise the body is a full edit.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse<PatchResponse>> {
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

  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ status: "error", message: "Invalid challenge." }, { status: 400 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json({ status: "error", message: "No gym or role is assigned to this account." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    let result: UpdateChallengeResult;
    if (endChallengeSchema.safeParse(body).success) {
      result = await endChallenge(scope, id);
    } else {
      const parsed = updateChallengeSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
      }
      result = await updateChallenge(scope, id, parsed.data);
    }

    if (result !== "ok") {
      const { message, status } = RESULT_ERRORS[result];
      return NextResponse.json({ status: "error", message }, { status });
    }
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/challenges PATCH]", { userId: user.id, challengeId: id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not update this challenge." }, { status: 500 });
  }
}
