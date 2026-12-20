import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAuthEvent } from "@/lib/audit";

// Announcing a new member-app version (2026-12-19). podHQ only queues the
// notice; podhq-client's /api/notifications/app-update cron sends it.
// Table in 0126_app_update_notices.sql.

const HISTORY_LENGTH = 5;
const UNIQUE_VIOLATION = "23505";

export type AppPlatform = "android" | "ios";

export interface AppUpdateNotice {
  id: number;
  platform: AppPlatform;
  version: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  sentCount: number | null;
}

export interface AppUpdatesSummary {
  /** Phones with notifications on. Counts only, never whose. */
  phones: Record<AppPlatform, number>;
  notices: AppUpdateNotice[];
}

interface NoticeRow {
  id: number;
  platform: AppPlatform;
  version: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  sent_count: number | null;
}

export async function getAppUpdatesSummary(): Promise<AppUpdatesSummary> {
  const admin = createAdminClient();
  const countPhones = (platform: AppPlatform) =>
    admin.from("push_device_tokens").select("id", { count: "exact", head: true }).eq("platform", platform);
  const [android, ios, notices] = await Promise.all([
    countPhones("android"),
    countPhones("ios"),
    admin
      .from("app_update_notices")
      .select("id, platform, version, created_at, started_at, finished_at, sent_count")
      .order("id", { ascending: false })
      .limit(HISTORY_LENGTH),
  ]);
  if (android.error) throw new Error(android.error.message);
  if (ios.error) throw new Error(ios.error.message);
  if (notices.error) throw new Error(notices.error.message);

  return {
    phones: { android: android.count ?? 0, ios: ios.count ?? 0 },
    notices: ((notices.data ?? []) as NoticeRow[]).map((row) => ({
      id: row.id,
      platform: row.platform,
      version: row.version,
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      sentCount: row.sent_count,
    })),
  };
}

export async function announceAppUpdate(
  platform: AppPlatform,
  version: string,
  actor: { userId: string; email: string }
): Promise<{ status: "ok" } | { status: "already_announced" }> {
  const { error } = await createAdminClient()
    .from("app_update_notices")
    .insert({ platform, version, created_by: actor.userId });
  if (error?.code === UNIQUE_VIOLATION) return { status: "already_announced" };
  if (error) throw new Error(error.message);

  await logAuthEvent({
    email: actor.email,
    userId: actor.userId,
    eventType: "admin_app_update_announced",
    detail: JSON.stringify({ platform, version }),
  });
  return { status: "ok" };
}
