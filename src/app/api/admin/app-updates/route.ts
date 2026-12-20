import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { requireMfaCode } from "@/lib/auth/require-mfa-code";
import { getGymScope } from "@/lib/auth/gym-scope";
import { announceAppUpdate, getAppUpdatesSummary } from "@/lib/data/app-updates";
import { announceAppUpdateSchema } from "@/lib/validation/app-updates";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/admin/app-updates");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope || scope.role !== "admin") {
      return NextResponse.json({ status: "error", message: "Admins only." }, { status: 403 });
    }
    return NextResponse.json({ status: "ok", ...(await getAppUpdatesSummary()) });
  } catch (err) {
    console.error("[api/admin/app-updates GET]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not load app updates. Try again." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/admin/app-updates");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope || scope.role !== "admin") {
      return NextResponse.json({ status: "error", message: "Admins only." }, { status: 403 });
    }
    // It messages every member with notifications on, so it needs a code.
    const codeNeeded = await requireMfaCode(supabase);
    if (codeNeeded) return codeNeeded;

    const parsed = announceAppUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }
    if (!user.email) {
      return NextResponse.json({ status: "error", message: "Account has no email on record." }, { status: 400 });
    }

    const result = await announceAppUpdate(parsed.data.platform, parsed.data.version, { userId: user.id, email: user.email });
    if (result.status === "already_announced") {
      return NextResponse.json(
        { status: "error", message: `Members have already been told about version ${parsed.data.version}.` },
        { status: 409 }
      );
    }
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/admin/app-updates POST]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not send this. Try again." }, { status: 500 });
  }
}
