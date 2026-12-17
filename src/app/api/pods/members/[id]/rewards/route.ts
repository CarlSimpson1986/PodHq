import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { setMemberRewardsExcluded } from "@/lib/data/rewards";
import { setMemberRewardsExcludedSchema } from "@/lib/validation/rewards";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolveGym } from "@/lib/auth/resolve-gym";

// Switch one member account out of points (2026-12-14), e.g. a staff
// member's own account. Gym-scoped like early access; audited.
export async function POST(request: NextRequest) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/pods/members/rewards");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json({ status: "error", message: "No gym or role is assigned to this account." }, { status: 403 });
    }
    const body = await request.json().catch(() => null);
    const parsed = setMemberRewardsExcludedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }
    const gym = resolveGym(scope, parsed.data.gym);
    if (!gym) {
      return NextResponse.json({ status: "error", message: "A valid gym must be specified." }, { status: 400 });
    }
    if (!user.email) {
      return NextResponse.json({ status: "error", message: "Account has no email on record." }, { status: 400 });
    }

    const result = await setMemberRewardsExcluded(gym, parsed.data.memberId, parsed.data.excluded, { userId: user.id, email: user.email });
    if (result.status === "not_found") {
      return NextResponse.json({ status: "error", message: "Member not found." }, { status: 404 });
    }
    if (result.status === "error") {
      console.error("[api/pods/members/rewards POST]", { userId: user.id, error: result.message });
      return NextResponse.json({ status: "error", message: "Could not update rewards for this member." }, { status: 500 });
    }
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/pods/members/rewards POST]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Something went wrong. Try again." }, { status: 500 });
  }
}
