import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { checkRateLimit } from "@/lib/rate-limit";
import { logAuthEvent } from "@/lib/audit";
import { openDoorForBooking } from "@/lib/data/door-help";

const schema = z.object({ bookingId: z.number().int().positive(), door: z.enum(["entrance", "room"]), confirmed: z.boolean().default(false) }).strict();

// Opens a real door for a member who's stuck outside. Admins for any gym,
// owners for their own. All the checks are in openDoorForBooking.
export async function POST(request: NextRequest) {
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return NextResponse.json({ status: "error", message: "Not signed in." }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(user.id, "/api/pods/open-door");
  if (!rateLimit.allowed) {
    return NextResponse.json({ status: "error", message: "Too many requests." }, { status: 429 });
  }

  try {
    const scope = await getGymScope(user.id);
    if (!scope) {
      return NextResponse.json({ status: "error", message: "No gym or role is assigned to this account." }, { status: 403 });
    }
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ status: "error", message: "Invalid request." }, { status: 400 });
    }

    const { bookingId, door, confirmed } = parsed.data;
    const result = await openDoorForBooking(bookingId, door, scope, confirmed);
    if (result.status === "not_found") {
      return NextResponse.json({ status: "error", message: "Booking not found." }, { status: 404 });
    }
    if (result.status === "blocked") {
      return NextResponse.json({ status: "error", message: result.message }, { status: 409 });
    }

    if (result.status === "confirm") {
      return NextResponse.json({ status: "confirm", message: result.message }, { status: 409 });
    }

    await logAuthEvent({
      email: user.email,
      userId: user.id,
      eventType: "staff_door_opened",
      detail: `${result.status === "ok" ? "opened" : "tried to open"} ${result.doorLabel} at ${result.gym} for member ${result.memberId}, booking ${bookingId}`,
    });

    if (result.status === "failed") {
      return NextResponse.json({ status: "error", message: result.message }, { status: 502 });
    }
    return NextResponse.json({ status: "ok" });
  } catch (err) {
    console.error("[api/pods/open-door POST]", { userId: user.id, error: err instanceof Error ? err.message : err });
    return NextResponse.json({ status: "error", message: "Something went wrong. Try again." }, { status: 500 });
  }
}
