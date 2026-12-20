"use client";

import { useEffect, useState, type FormEvent } from "react";
import { stepUpFetch } from "@/lib/step-up";
import type { AppPlatform, AppUpdateNotice, AppUpdatesSummary } from "@/lib/data/app-updates";

const buttonClass =
  "rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-hover disabled:opacity-50";
const ghostButtonClass =
  "rounded-md border border-card-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-background disabled:opacity-50";

type ApiBody = ({ status: "ok" } & AppUpdatesSummary) | { status: string; message?: string };

async function fetchSummary(): Promise<AppUpdatesSummary> {
  const body: ApiBody = await (await fetch("/api/admin/app-updates")).json();
  if (!("notices" in body)) throw new Error(body.message ?? "Could not load app updates.");
  return { phones: body.phones, notices: body.notices };
}

const PLATFORM_NAMES: Record<AppPlatform, string> = { android: "Android", ios: "iPhone" };
const STORE_NAMES: Record<AppPlatform, string> = { android: "Google Play", ios: "the App Store" };

function phones(count: number, platform: AppPlatform): string {
  const name = platform === "ios" ? "iPhone" : "Android phone";
  return `${count.toLocaleString("en-GB")} ${name}${count === 1 ? "" : "s"}`;
}

function describe(notice: AppUpdateNotice): string {
  if (notice.finishedAt) return `sent to ${phones(notice.sentCount ?? 0, notice.platform)}`;
  if (notice.startedAt) return "sending";
  return "waiting to send, usually within 5 minutes";
}

// Tells members a new Android or iPhone version is out (2026-12-19,
// iPhone added 2026-12-20; iPhones need app 1.3.0 to receive it).
export function AppUpdateCard() {
  const [summary, setSummary] = useState<AppUpdatesSummary | null>(null);
  const [platform, setPlatform] = useState<AppPlatform>("android");
  const [version, setVersion] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSummary()
      .then((loaded) => !cancelled && setSummary(loaded))
      .catch(() => !cancelled && setError("Could not load app updates. Refresh the page to try again."));
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setConfirming(true);
  }

  async function send() {
    setSending(true);
    setError(null);
    try {
      const res = await stepUpFetch("/api/admin/app-updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, version: version.trim() }),
      });
      const body: { status: string; message?: string } = await res.json();
      setConfirming(false);
      if (body.status !== "ok") {
        setError(body.message ?? "Could not send this. Try again.");
        return;
      }
      setVersion("");
      setSummary(await fetchSummary());
    } catch {
      setError("Something went wrong. Refresh the page to see whether it was sent.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card-glass p-5">
      <p className="text-sm font-semibold text-foreground">Tell members about an app update</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Sends a notification to phones with notifications on. Only use it for important updates, and only once the new
        version is live in the store. iPhones can only receive it once they have version 1.3.0 or later.
      </p>

      {!summary ? (
        !error && <p className="mt-4 text-sm text-muted-foreground">Loading...</p>
      ) : confirming ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p className="text-sm text-foreground">
            Send to {phones(summary.phones[platform], platform)} that version {version.trim()} is out? This can&apos;t be undone.
          </p>
          <button type="button" onClick={send} disabled={sending} className={buttonClass}>
            {sending ? "Sending..." : "Yes, send"}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={sending} className={ghostButtonClass}>
            Cancel
          </button>
        </div>
      ) : (
        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="app-platform" className="mb-1 block text-xs text-muted-foreground">
              App
            </label>
            <select
              id="app-platform"
              value={platform}
              onChange={(e) => setPlatform(e.target.value as AppPlatform)}
              className="rounded-md border border-card-border bg-background px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
            >
              <option value="android">Android</option>
              <option value="ios">iPhone</option>
            </select>
          </div>
          <div>
            <label htmlFor="app-version" className="mb-1 block text-xs text-muted-foreground">
              Version
            </label>
            <input
              id="app-version"
              required
              pattern="\s*\d+(\.\d+){1,2}\s*"
              title={`As it appears in ${STORE_NAMES[platform]}, for example 1.3.0`}
              placeholder="1.3.0"
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className="w-32 rounded-md border border-card-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
            />
          </div>
          <button type="submit" className={buttonClass}>
            Send notification
          </button>
        </form>
      )}

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      {summary && summary.notices.length > 0 && (
        <ul className="mt-4 space-y-1 text-xs text-muted-foreground">
          {summary.notices.map((notice) => (
            <li key={notice.id}>
              {PLATFORM_NAMES[notice.platform]} {notice.version}, {new Date(notice.createdAt).toLocaleDateString("en-GB", { timeZone: "Europe/London" })}: {describe(notice)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
