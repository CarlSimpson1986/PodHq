import { createSessionClient } from "@/lib/supabase/server";
import { getGymScope } from "@/lib/auth/gym-scope";
import { getDoorHelp } from "@/lib/data/door-help";
import { OpenDoorView } from "@/components/pods/open-door-view";

export default async function OpenDoorPage({ params }: { params: Promise<{ bookingId: string }> }) {
  const bookingId = Number((await params).bookingId);
  const supabase = await createSessionClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const scope = user ? await getGymScope(user.id) : null;
  const detail = scope && Number.isInteger(bookingId) && bookingId > 0 ? await getDoorHelp(bookingId, scope) : null;

  if (!detail) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <p className="text-sm text-danger">Booking not found.</p>
      </main>
    );
  }
  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <OpenDoorView detail={detail} />
    </div>
  );
}
