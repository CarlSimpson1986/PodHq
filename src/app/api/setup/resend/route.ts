import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { requireMfaCode } from "@/lib/auth/require-mfa-code";
import { getGymScope } from "@/lib/auth/gym-scope";
import { getResendConfigSummary, upsertResendConfig } from "@/lib/data/resend-config";
import { upsertResendConfigSchema } from "@/lib/validation/resend-config";
import { GYM_NAMES, type GymName } from "@/lib/data/types";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";

function isGymName(value: string): value is GymName {
  return (GYM_NAMES as readonly string[]).includes(value);
}

// Admin-only, no owner fallback — same reasoning as /api/setup/brevo:
// entering a third-party API key is a technical credential-entry task tied
// to an account the franchisor sets up on the gym's behalf, not a business
// decision like pricing.
export async function GET(request: NextRequest) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/setup/resend");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json(
        { status: "error", message: "No gym or role is assigned to this account." },
        { status: 403 }
      );
    }
    if (scope.role !== "admin") {
      return NextResponse.json({ status: "error", message: "Admins only." }, { status: 403 });
    }

    const gymParam = request.nextUrl.searchParams.get("gym");
    const gym = gymParam && isGymName(gymParam) ? gymParam : null;
    if (!gym) {
      return NextResponse.json({ status: "ok", gym: null, config: null });
    }

    const config = await getResendConfigSummary(gym);
    return NextResponse.json({ status: "ok", gym, config });
  } catch (err) {
    console.error("[api/setup/resend GET]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Could not load the Resend config." }, { status: 500 });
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

  const rateLimit = await checkRateLimit(user.id, "/api/setup/resend");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json(
        { status: "error", message: "No gym or role is assigned to this account." },
        { status: 403 }
      );
    }
    if (scope.role !== "admin") {
      return NextResponse.json({ status: "error", message: "Admins only." }, { status: 403 });
    }

    const codeNeeded = await requireMfaCode(supabase);
    if (codeNeeded) return codeNeeded;

    const body = await request.json().catch(() => null);
    const parsed = upsertResendConfigSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { status: "error", message: parsed.error.issues[0]?.message ?? "Invalid request." },
        { status: 400 }
      );
    }

    const gym = parsed.data.gym && isGymName(parsed.data.gym) ? parsed.data.gym : null;
    if (!gym) {
      return NextResponse.json({ status: "error", message: "A valid gym must be specified." }, { status: 400 });
    }

    const result = await upsertResendConfig(gym, parsed.data.apiKey, parsed.data.fromAddress, parsed.data.fromName, user.id);
    if (result.status === "error") {
      console.error("[api/setup/resend POST]", { userId: user.id, error: result.message });
      return NextResponse.json({ status: "error", message: "Could not save this config." }, { status: 500 });
    }

    await logAuthEvent({
      email: user.email ?? "",
      userId: user.id,
      eventType: "setup_resend_key_updated",
      detail: JSON.stringify({ gym, fromAddress: parsed.data.fromAddress }),
    });

    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/setup/resend POST]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Something went wrong. Try again." }, { status: 500 });
  }
}
