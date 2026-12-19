import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuthEvent } from "@/lib/audit";

// Announcing a new member-app version (2026-12-19). podHQ only queues the
// notice; podhq-client's /api/notifications/app-update cron sends it.
// Table in 0126_app_update_notices.sql.

const HISTORY_LENGTH = 5;
const UNIQUE_VIOLATION = "23505";

export interface AppUpdateNotice {
  id: number;
  version: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  sentCount: number | null;
}

export interface AppUpdatesSummary {
  /** Android phones with notifications on. A count only, never whose. */
  androidPhones: number;
  notices: AppUpdateNotice[];
}

interface NoticeRow {
  id: number;
  version: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  sent_count: number | null;
}

export async function getAppUpdatesSummary(): Promise<AppUpdatesSummary> {
  const admin = createAdminClient();
  const [phones, notices] = await Promise.all([
    admin.from("push_device_tokens").select("id", { count: "exact", head: true }).eq("platform", "android"),
    admin
      .from("app_update_notices")
      .select("id, version, created_at, started_at, finished_at, sent_count")
      .eq("platform", "android")
      .order("id", { ascending: false })
      .limit(HISTORY_LENGTH),
  ]);
  if (phones.error) throw new Error(phones.error.message);
  if (notices.error) throw new Error(notices.error.message);

  return {
    androidPhones: phones.count ?? 0,
    notices: ((notices.data ?? []) as NoticeRow[]).map((row) => ({
      id: row.id,
      version: row.version,
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      sentCount: row.sent_count,
    })),
  };
}

export async function announceAndroidUpdate(
  version: string,
  actor: { userId: string; email: string }
): Promise<{ status: "ok" } | { status: "already_announced" }> {
  const { error } = await createAdminClient()
    .from("app_update_notices")
    .insert({ platform: "android", version, created_by: actor.userId });
  if (error?.code === UNIQUE_VIOLATION) return { status: "already_announced" };
  if (error) throw new Error(error.message);

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "admin_app_update_announced",
    detail: JSON.stringify({ platform: "android", version }),
  });
  return { status: "ok" };
}
