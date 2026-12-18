import { NextResponse, type NextRequest } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { mfaVerifySchema } from "@/lib/validation/auth";
import { logAuthEvent } from "@/lib/audit";
import { checkMfaLockout } from "@/lib/auth/lockout";
import { getRequestIp } from "@/lib/request-ip";
import { getGymScope } from "@/lib/auth/gym-scope";
import { trustDevice, trustedDeviceCookieOptions, TRUSTED_DEVICE_COOKIE } from "@/lib/auth/trusted-device";

export async function POST(request: NextRequest) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "error", message: "Invalid request." }, { status: 400 });
  }

  const parsed = mfaVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ status: "error", message: "Enter the 6-digit code." }, { status: 400 });
  }
  const { factorId, code, trustDevice: trustRequested } = parsed.data;
  const ip = getRequestIp(request);

  const lockout = await checkMfaLockout(user.id);
  if (lockout.locked) {
    if (lockout.reason === "account_locked") {
      await logAuthEvent({
        email: user.email,
        userId: user.id,
        eventType: "account_locked",
        ipAddress: ip,
        detail: "mfa",
      });
      return NextResponse.json(
        { status: "error", message: "Too many incorrect codes. Contact your admin to reset MFA." },
        { status: 423 }
      );
    }
    return NextResponse.json(
      { status: "error", message: "Too many attempts. Try again in a few minutes." },
      { status: 429 }
    );
  }

  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const isFirstTimeEnrolment = (factorsData?.all ?? []).find((f) => f.id === factorId)?.status === "unverified";

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });

  if (error) {
    await logAuthEvent({
      email: user.email,
      userId: user.id,
      eventType: "mfa_challenge_failure",
      ipAddress: ip,
      detail: error.message,
    });
    return NextResponse.json({ status: "error", message: "Incorrect code. Try again." }, { status: 401 });
  }

  // Admin only, checked here rather than trusting the checkbox. A failure
  // to save never blocks the login: the next one just asks for a code.
  let deviceToken: string | null = null;
  if (trustRequested) {
    const scope = await getGymScope(user.id).catch(() => null);
    if (scope?.role === "admin") deviceToken = await trustDevice(user.id, factorId);
  }

  await logAuthEvent({
    email: user.email,
    userId: user.id,
    eventType: isFirstTimeEnrolment ? "mfa_enrolled" : "mfa_challenge_success",
    ipAddress: ip,
    detail: deviceToken ? "trusted_device_added" : undefined,
  });

  const response = NextResponse.json({ status: "ok" });
  if (deviceToken) response.cookies.set(TRUSTED_DEVICE_COOKIE, deviceToken, trustedDeviceCookieOptions);
  return response;
}
