"use client";

import { useState } from "react";
import type { MemberVisitCard } from "@/lib/data/rewards";
import { VISITS_PER_REWARD } from "@/lib/rewards-rules";

const ghostButtonClass = "rounded-md border border-card-border px-3 py-1 text-xs text-muted-foreground disabled:opacity-50";

function formatVisitDay(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

// A member's rewards visit card on their podHq profile (2026-12-17), with
// a switch to keep a staff member's own account out of rewards.
export function MemberPointsCard({ gym, memberId, card }: { gym: string; memberId: number; card: MemberVisitCard }) {
  const [excluded, setExcluded] = useState(card.excluded);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleToggle() {
    setSaving(true);
    setError("");
    const next = !excluded;
    try {
      const res = await fetch(`/api/pods/members/${memberId}/rewards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gym, memberId, excluded: next }),
      });
      const body = await res.json();
      if (body.status !== "ok") {
        setError(body.message ?? "Could not update rewards for this member.");
        return;
      }
      setExcluded(next);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card-glass mt-6 p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Rewards visit card</h2>
          <p className="mt-1 text-2xl font-semibold text-foreground">
            {card.onCard} <span className="text-sm font-normal text-muted-foreground">of {VISITS_PER_REWARD} visits</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {card.totalVisits} {card.totalVisits === 1 ? "visit" : "visits"} counted, {card.freeSessionsEarned} free{" "}
            {card.freeSessionsEarned === 1 ? "session" : "sessions"} earned
          </p>
          {excluded && <p className="text-xs text-muted-foreground">This account doesn&apos;t collect visits.</p>}
        </div>
        <button type="button" onClick={handleToggle} disabled={saving} className={ghostButtonClass}>
          {saving ? "Saving..." : excluded ? "Let this account earn rewards" : "Stop this account earning rewards (e.g. staff)"}
        </button>
      </div>
      {error && <p className="mt-1 text-right text-xs text-danger">{error}</p>}

      {card.recentVisits.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No visits counted yet.</p>
      ) : (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground">Recent visits</p>
          <ul className="mt-1 text-sm">
            {card.recentVisits.map((day) => (
              <li key={day} className="border-t border-card-border py-1.5">
                {formatVisitDay(day)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
