"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDate, formatNumber } from "@/lib/format";
import type { GymName } from "@/lib/data/types";
import { summariseTrials, TRIAL_STATUSES, TRIAL_STATUS_LABELS, type TrialStatus } from "@/lib/trial-status";
import { GymSelect } from "@/components/ui/gym-select";
import { TrialTag } from "@/components/trials/trial-tag";

export interface TrialRow {
  id: number;
  name: string;
  gym: GymName;
  status: TrialStatus;
  trialStartedAt: string | null;
  trialExpiresAt: string | null;
}

export function TrialsView({ role, gym, rows }: { role: "admin" | "owner"; gym: GymName | null; rows: TrialRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<TrialStatus | "all">("all");
  const summary = summariseTrials(rows.map((r) => r.status));
  const visible = filter === "all" ? rows : rows.filter((r) => r.status === filter);

  const tiles = [
    { label: "Trial pending", value: formatNumber(summary.pending) },
    { label: "Trial active", value: formatNumber(summary.active) },
    { label: "Trial expired", value: formatNumber(summary.expired) },
    { label: "Converted", value: formatNumber(summary.converted) },
    {
      label: "Conversion rate",
      value: summary.conversionRate === null ? "—" : `${Math.round(summary.conversionRate * 100)}%`,
    },
  ];

  return (
    <div>
      <h1 className="text-xl font-semibold text-foreground">Pod Coach trials — {gym ?? "All gyms"}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Members who started the 10-day free Pod Coach trial. Tags update automatically; conversion rate is converted ÷
        (expired + converted).
      </p>

      {role === "admin" && (
        <div className="mt-6">
          <GymSelect value={gym} onChange={(next) => router.push(next ? `/trials?gym=${encodeURIComponent(next)}` : "/trials")} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="card-glass p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">{t.value}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 card-glass p-5">
        <div className="flex flex-wrap gap-1 rounded-md border border-card-border bg-card p-1" role="group" aria-label="Filter by tag">
          {(["all", ...TRIAL_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === filter}
              onClick={() => setFilter(s)}
              className={`rounded px-2.5 py-1 text-sm transition-colors ${
                s === filter ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-background"
              }`}
            >
              {s === "all" ? "All" : TRIAL_STATUS_LABELS[s]}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No members with this tag.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-card-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-normal">Member</th>
                  <th className="py-2 pr-3 font-normal">Gym</th>
                  <th className="py-2 pr-3 font-normal">Tag</th>
                  <th className="py-2 pr-3 font-normal">Trial started</th>
                  <th className="py-2 font-normal">Trial ends</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-card-border last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={`/pods/members/${r.id}`} className="text-foreground hover:underline">
                        {r.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground">{r.gym}</td>
                    <td className="py-2 pr-3">
                      <TrialTag status={r.status} />
                    </td>
                    <td className="py-2 pr-3 text-muted-foreground">
                      {r.trialStartedAt ? formatDate(r.trialStartedAt) : "Not yet"}
                    </td>
                    <td className="py-2 text-muted-foreground">{r.trialExpiresAt ? formatDate(r.trialExpiresAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
