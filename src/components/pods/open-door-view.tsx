"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Door, DoorHelpDetail } from "@/lib/data/door-help";
import type { DoorCheck } from "@/lib/door-checks";

const CHECK_STYLE: Record<DoorCheck["state"], { mark: string; word: string; className: string }> = {
  pass: { mark: "✓", word: "OK", className: "text-success" },
  warn: { mark: "!", word: "Check", className: "text-foreground" },
  fail: { mark: "✕", word: "Stopped", className: "text-danger" },
};

function formatTime(iso: string, withDay = false): string {
  return new Date(iso).toLocaleString("en-GB", {
    ...(withDay ? { weekday: "short", day: "numeric", month: "short" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/London",
  });
}

// Reached from the "didn't open" email, usually on a phone: who it is,
// the three checks, then a button for each door.
export function OpenDoorView({ detail }: { detail: DoorHelpDetail }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<Door | null>(null);
  const [opening, setOpening] = useState(false);
  const [signedOut, setSignedOut] = useState(false);
  // All three checks passed, so their phone puts them at the gym: one tap
  // is enough. Anything less and staff confirm first (Carl, 2026-12-20).
  const atTheGym = detail.checks.every((check) => check.state === "pass");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function open(door: Door, label: string, confirmed: boolean) {
    setOpening(true);
    setResult(null);
    try {
      const res = await fetch("/api/pods/open-door", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId: detail.bookingId, door, confirmed }),
      });
      // The proxy sends a signed-out request to the login page.
      if (res.redirected) {
        setSignedOut(true);
        return;
      }
      const body = (await res.json().catch(() => ({ status: "error" }))) as { status: string; message?: string };
      // Their location has changed since this page loaded: show the new
      // checks and ask before unlocking.
      if (body.status === "confirm") {
        setResult({ ok: false, message: body.message ?? "Check they're at the door first." });
        setConfirming(door);
        router.refresh();
        return;
      }
      setConfirming(null);
      setResult(
        body.status === "ok"
          ? { ok: true, message: `${label} unlocked. It locks again after a few seconds.` }
          : { ok: false, message: body.message ?? "The door didn't open." }
      );
    } catch {
      setResult({ ok: false, message: "Couldn't reach podHQ. Check your signal and try again." });
    } finally {
      setOpening(false);
    }
  }

  return (
    <div className="card-glass space-y-5 p-5">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Open door for {detail.memberName}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {detail.gym}, {detail.roomLabel}, {formatTime(detail.slotStart, true)}
        </p>
        <p className="mt-2 flex gap-4 text-sm">
          {detail.mobile && (
            <a href={`tel:${detail.mobile.replace(/\s+/g, "")}`} className="font-medium text-foreground underline">
              Ring {detail.mobile}
            </a>
          )}
          <Link href={`/pods/members/${detail.memberId}`} className="text-foreground underline">
            View profile
          </Link>
        </p>
      </div>

      <ul className="space-y-3">
        {detail.checks.map((check) => {
          const style = CHECK_STYLE[check.state];
          return (
            <li key={check.label} className="flex gap-3 text-sm">
              <span aria-hidden="true" className={`w-4 shrink-0 text-center font-bold ${style.className}`}>
                {style.mark}
              </span>
              <span>
                <span className="font-medium text-foreground">
                  {check.label}: {style.word}
                </span>
                <span className="block text-muted-foreground">{check.detail}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {detail.lastAttempt && (
        <p className="text-xs text-muted-foreground">
          Last try at {formatTime(detail.lastAttempt.at)}: {detail.lastAttempt.success ? "opened" : "didn't open"}
          {detail.lastAttempt.response ? ` (${detail.lastAttempt.response})` : ""}
        </p>
      )}

      {detail.canOpen && (
        <div className="space-y-2">
          {detail.doors.map(({ door, label }) =>
            confirming === door ? (
              <div key={door} className="space-y-2 rounded-md border border-card-border p-3">
                <p className="text-sm text-foreground">Is {detail.memberName} at the door now? This unlocks it straight away.</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => open(door, label, true)}
                    disabled={opening}
                    className="flex-1 rounded-md bg-accent px-3 py-3 text-sm font-semibold text-accent-foreground disabled:opacity-50"
                  >
                    {opening ? "Unlocking..." : "Yes, unlock"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    disabled={opening}
                    className="rounded-md border border-card-border px-4 py-3 text-sm text-foreground"
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <button
                key={door}
                type="button"
                onClick={() => {
                  setResult(null);
                  if (atTheGym) open(door, label, false);
                  else setConfirming(door);
                }}
                disabled={opening}
                className="w-full rounded-md bg-accent px-3 py-3 text-sm font-semibold text-accent-foreground disabled:opacity-50"
              >
                {opening && atTheGym ? "Unlocking..." : `Unlock ${label.toLowerCase()}`}
              </button>
            )
          )}
        </div>
      )}

      {signedOut && (
        <p role="status" className="text-sm text-danger">
          You&apos;ve been signed out.{" "}
          <a href={`/login?next=/pods/open-door/${detail.bookingId}`} className="font-medium underline">
            Sign in to open the door
          </a>
        </p>
      )}

      {result && (
        <p role="status" className={`text-sm ${result.ok ? "text-success" : "text-danger"}`}>
          {result.message}
        </p>
      )}

      <button type="button" onClick={() => router.refresh()} className="py-3 text-sm text-muted-foreground underline">
        Refresh checks
      </button>
    </div>
  );
}
