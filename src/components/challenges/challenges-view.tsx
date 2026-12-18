"use client";

import { useState } from "react";
import type { Challenge } from "@/lib/data/challenges";
import type { GymName } from "@/lib/data/types";
import type { ChallengeStatus } from "@/lib/challenges/dates";
import { GymSelect } from "@/components/ui/gym-select";

const buttonClass =
  "rounded-md bg-gradient-to-r from-accent to-accent-hover px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50";
const secondaryButtonClass =
  "rounded-md border border-card-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-background disabled:opacity-50";
const dangerButtonClass =
  "rounded-md border border-danger/60 bg-card px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-background disabled:opacity-50";
const inputClass = "w-full rounded-md border border-card-border bg-card px-2 py-1.5 text-sm text-foreground";
const labelClass = "text-xs text-muted-foreground";

const STATUS_ORDER: ChallengeStatus[] = ["active", "upcoming", "finished"];
const STATUS_HEADINGS: Record<ChallengeStatus, string> = {
  active: "Running now",
  upcoming: "Starting soon",
  finished: "Finished",
};

interface FormState {
  title: string;
  description: string;
  target: string;
  startsOn: string;
  endsOn: string;
}

const emptyForm: FormState = { title: "", description: "", target: "", startsOn: "", endsOn: "" };

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function ChallengeForm({
  initial,
  saving,
  rulesLocked,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: FormState;
  saving: boolean;
  rulesLocked: boolean;
  submitLabel: string;
  onSubmit: (form: FormState) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(initial);

  return (
    <div className="space-y-3 rounded-md border border-card-border p-3">
      <div>
        <label className={labelClass} htmlFor="challenge-title">
          Title
        </label>
        <input
          id="challenge-title"
          placeholder="e.g. January Kickstart"
          maxLength={80}
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          className={inputClass}
        />
      </div>
      <div>
        <label className={labelClass} htmlFor="challenge-description">
          Description (optional)
        </label>
        <textarea
          id="challenge-description"
          rows={2}
          maxLength={500}
          placeholder="e.g. Start the year strong: 12 sessions before the end of January."
          value={form.description}
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          className={inputClass}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className={labelClass} htmlFor="challenge-target">
            Target sessions
          </label>
          <input
            id="challenge-target"
            type="number"
            min={1}
            disabled={rulesLocked}
            placeholder="e.g. 12"
            value={form.target}
            onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="challenge-start">
            Starts
          </label>
          <input
            id="challenge-start"
            type="date"
            disabled={rulesLocked}
            value={form.startsOn}
            onChange={(e) => setForm((f) => ({ ...f, startsOn: e.target.value }))}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="challenge-end">
            Ends
          </label>
          <input
            id="challenge-end"
            type="date"
            disabled={rulesLocked}
            value={form.endsOn}
            onChange={(e) => setForm((f) => ({ ...f, endsOn: e.target.value }))}
            className={inputClass}
          />
        </div>
      </div>
      {rulesLocked && <p className="text-xs text-muted-foreground">The target and dates are fixed once a challenge has started.</p>}
      <p className="text-xs text-muted-foreground">One session counts per day, from verified door unlocks only.</p>
      <div className="flex gap-2">
        <button type="button" disabled={saving} onClick={() => onSubmit(form)} className={buttonClass}>
          {saving ? "Saving…" : submitLabel}
        </button>
        <button type="button" disabled={saving} onClick={onCancel} className={secondaryButtonClass}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function ChallengesView({
  role,
  ownGym,
  initialChallenges,
}: {
  role: "admin" | "owner";
  ownGym: GymName | null;
  initialChallenges: Challenge[];
}) {
  const [challenges, setChallenges] = useState<Challenge[]>(initialChallenges);
  const [adding, setAdding] = useState(false);
  const [newGym, setNewGym] = useState<GymName | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmEndId, setConfirmEndId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function reload() {
    const res = await fetch("/api/challenges");
    const body = await res.json();
    if (body.status === "ok") setChallenges(body.challenges);
    else setError(body.message ?? "Could not load challenges.");
  }

  function toPayload(form: FormState) {
    return {
      title: form.title.trim(),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      target: Number(form.target),
      startsOn: form.startsOn,
      endsOn: form.endsOn,
    };
  }

  async function send(url: string, method: "POST" | "PATCH", payload: object, onDone: () => void) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await res.json();
      if (body.status !== "ok") {
        setError(body.message ?? "Something went wrong. Try again.");
        return;
      }
      onDone();
      await reload();
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }

  function handleCreate(form: FormState) {
    if (!form.title.trim() || !form.target || !form.startsOn || !form.endsOn) {
      setError("Fill in a title, a target and both dates.");
      return;
    }
    const gym = role === "owner" ? ownGym : newGym;
    send("/api/challenges", "POST", { ...toPayload(form), gym }, () => setAdding(false));
  }

  function handleEdit(id: number, form: FormState) {
    send(`/api/challenges/${id}`, "PATCH", toPayload(form), () => setEditingId(null));
  }

  function handleEnd(id: number) {
    send(`/api/challenges/${id}`, "PATCH", { end: true }, () => setConfirmEndId(null));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-foreground">Challenges</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Official challenges members join in the app. Progress counts verified door unlocks only, one per day.
          </p>
        </div>
        {!adding && (
          <button type="button" onClick={() => setAdding(true)} className={buttonClass}>
            New challenge
          </button>
        )}
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {adding && (
        <section className="card-glass space-y-3 p-4">
          <h2 className="text-sm font-semibold text-foreground">New challenge</h2>
          {role === "admin" ? (
            <div>
              <p className={labelClass}>Which gym? &quot;All gyms&quot; makes it network-wide.</p>
              <div className="mt-1">
                <GymSelect value={newGym} onChange={setNewGym} remember={false} />
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">For {ownGym} members.</p>
          )}
          <ChallengeForm
            initial={emptyForm}
            saving={saving}
            rulesLocked={false}
            submitLabel="Create challenge"
            onSubmit={handleCreate}
            onCancel={() => setAdding(false)}
          />
        </section>
      )}

      {challenges.length === 0 && !adding && (
        <section className="card-glass p-4">
          <p className="text-sm text-muted-foreground">No challenges yet. Create one and it appears in the member app straight away.</p>
        </section>
      )}

      {STATUS_ORDER.map((status) => {
        const group = challenges.filter((c) => c.status === status);
        if (group.length === 0) return null;
        return (
          <section key={status} className="space-y-3">
            <h2 className="text-sm font-semibold text-foreground">{STATUS_HEADINGS[status]}</h2>
            {group.map((challenge) => (
              <article key={challenge.id} className="card-glass p-4">
                {editingId === challenge.id ? (
                  <ChallengeForm
                    initial={{
                      title: challenge.title,
                      description: challenge.description ?? "",
                      target: String(challenge.target),
                      startsOn: challenge.startsOn,
                      endsOn: challenge.endsOn,
                    }}
                    saving={saving}
                    rulesLocked={challenge.status !== "upcoming"}
                    submitLabel="Save changes"
                    onSubmit={(form) => handleEdit(challenge.id, form)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{challenge.title}</p>
                      {challenge.description && <p className="mt-0.5 text-sm text-muted-foreground">{challenge.description}</p>}
                      <p className="mt-2 text-xs text-muted-foreground">
                        {challenge.target} sessions · {formatDate(challenge.startsOn)} to {formatDate(challenge.endsOn)} ·{" "}
                        {challenge.gym ?? "Network-wide"} · {challenge.participantCount} joined
                        {challenge.endedAt ? " · ended early" : ""}
                      </p>
                    </div>
                    {challenge.canManage && challenge.status !== "finished" && (
                      <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={() => setEditingId(challenge.id)} className={secondaryButtonClass}>
                          Edit
                        </button>
                        {confirmEndId === challenge.id ? (
                          <>
                            <button type="button" disabled={saving} onClick={() => handleEnd(challenge.id)} className={dangerButtonClass}>
                              Confirm end
                            </button>
                            <button type="button" onClick={() => setConfirmEndId(null)} className={secondaryButtonClass}>
                              Keep it
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmEndId(challenge.id)} className={dangerButtonClass}>
                            End now
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
