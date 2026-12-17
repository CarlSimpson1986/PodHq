"use client";

import { useEffect, useState } from "react";
import type { GymName } from "@/lib/data/types";

const ghostButtonClass =
  "rounded-md border border-card-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-background disabled:opacity-50";

// A gym's rewards on/off switch (2026-12-14). On by default; a gym that
// stays in pays for its own members' free sessions. Carl's advice is to
// stay in, so switching off asks first.
export function RewardsSettingView({ gym }: { gym: GymName | null }) {
  // Each piece of state remembers which gym it belongs to, so switching gym
  // shows "Loading..." without resetting state inside the effect.
  const [loaded, setLoaded] = useState<{ gym: GymName; enabled: boolean } | null>(null);
  const [confirmingGym, setConfirmingGym] = useState<GymName | null>(null);
  const [failure, setFailure] = useState<{ gym: GymName | null; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const enabled = gym && loaded?.gym === gym ? loaded.enabled : null;
  const confirmingOff = gym !== null && confirmingGym === gym;
  const error = failure && failure.gym === gym ? failure.message : null;

  useEffect(() => {
    if (!gym) return;
    let cancelled = false;
    fetch(`/api/setup/rewards?gym=${encodeURIComponent(gym)}`)
      .then((res) => res.json())
      .then((body) => {
        if (cancelled) return;
        if (body.status !== "ok") setFailure({ gym, message: body.message ?? "Could not load the rewards setting." });
        else setLoaded({ gym, enabled: body.enabled });
      })
      .catch(() => {
        if (!cancelled) setFailure({ gym, message: "Something went wrong. Try again." });
      });
    return () => {
      cancelled = true;
    };
  }, [gym]);

  async function save(next: boolean) {
    if (!gym) return;
    setSaving(true);
    setFailure(null);
    try {
      const res = await fetch("/api/setup/rewards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gym, enabled: next }),
      });
      const body = await res.json();
      if (body.status !== "ok") {
        setFailure({ gym, message: body.message ?? "Could not save the rewards setting." });
        return;
      }
      setLoaded({ gym, enabled: next });
      setConfirmingGym(null);
    } catch {
      setFailure({ gym, message: "Something went wrong. Try again." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card-glass p-4">
      <h2 className="text-sm font-semibold text-foreground">My Fit Pod Rewards</h2>
      <p className="text-xs text-muted-foreground">
        Every 10 visits (one a day, by door unlock) adds a free session credit to a member&apos;s account automatically. Your gym
        pays for its own members&apos; free sessions. We strongly recommend staying in: rewards keep regulars coming back.
      </p>

      {!gym ? (
        <p className="mt-3 text-sm text-muted-foreground">Select a gym above to see its rewards setting.</p>
      ) : enabled === null ? (
        !error && <p className="mt-3 text-sm text-muted-foreground">Loading...</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${enabled ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
            {enabled ? "Rewards on" : "Rewards off"}
          </span>
          {enabled && !confirmingOff && (
            <button type="button" onClick={() => setConfirmingGym(gym)} className={ghostButtonClass}>
              Turn rewards off
            </button>
          )}
          {enabled && confirmingOff && (
            <>
              <span className="text-xs text-foreground">Members at {gym} will stop collecting visits towards free sessions. Turn off?</span>
              <button type="button" onClick={() => save(false)} disabled={saving} className={ghostButtonClass}>
                {saving ? "Saving..." : "Yes, turn off"}
              </button>
              <button type="button" onClick={() => setConfirmingGym(null)} disabled={saving} className={ghostButtonClass}>
                Keep rewards on
              </button>
            </>
          )}
          {!enabled && (
            <button type="button" onClick={() => save(true)} disabled={saving} className={ghostButtonClass}>
              {saving ? "Saving..." : "Turn rewards on"}
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}
