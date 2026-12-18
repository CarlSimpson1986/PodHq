import { NextResponse } from "next/server";
import { createSessionClient } from "@/lib/supabase/server";
import { logAuthEvent } from "@/lib/audit";

export async function POST() {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // This device only. The default scope is global, which also signed the
  // same account out of podhq-client and every other browser.
  await supabase.auth.signOut({ scope: "local" });

  if (user?.email) {
    await logAuthEvent({ email: user.email, userId: user.id, eventType: "logout" });
  }

  return NextResponse.json({ status: "ok" });
}
