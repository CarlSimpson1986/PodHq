import { NextResponse } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";

export async function GET() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    return NextResponse.json({ status: "error", message: "Could not load MFA factors." }, { status: 400 });
  }

  const scope = await getGymScope(user.id).catch(() => null);

  return NextResponse.json({
    status: "ok",
    canTrustDevice: scope?.role === "admin",
    factors: data.totp.map((f) => ({ id: f.id, friendlyName: f.friendly_name })),
  });
}
