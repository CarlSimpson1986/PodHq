"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { setStepUpPrompt } from "@/lib/step-up";

export function StepUpDialog() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resolveRef = useRef<((ok: boolean) => void) | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setStepUpPrompt(
      () =>
        new Promise<boolean>((resolve) => {
          resolveRef.current?.(false);
          resolveRef.current = resolve;
          setCode("");
          setError(null);
          if (!dialogRef.current?.open) dialogRef.current?.showModal();
        })
    );
    return () => {
      setStepUpPrompt(null);
      resolveRef.current?.(false);
      resolveRef.current = null;
    };
  }, []);

  function finish(ok: boolean) {
    resolveRef.current?.(ok);
    resolveRef.current = null;
    dialogRef.current?.close();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const factorsBody = await (await fetch("/api/auth/mfa/factors")).json();
      const factorId = factorsBody.factors?.[0]?.id;
      if (!factorId) {
        setError("No authenticator found.");
        return;
      }
      const res = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factorId, code }),
      });
      const body = await res.json();
      if (body.status === "ok") finish(true);
      else setError(body.message ?? "Incorrect code. Try again.");
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="step-up-title"
      onClose={() => finish(false)}
      className="m-auto w-full max-w-sm rounded-lg border border-card-border bg-card p-5 text-foreground backdrop:bg-black/60"
    >
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div>
          <h2 id="step-up-title" className="text-base font-semibold">
            Confirm it&rsquo;s you
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This device is trusted, but this action still needs the 6-digit code from your authenticator app.
          </p>
        </div>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="6-digit code"
          maxLength={6}
          required
          autoFocus
          className="w-full rounded-md border border-card-border bg-background px-3 py-2 text-center text-lg tracking-[0.5em] text-foreground focus:border-accent focus:outline-none"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => finish(false)}
            className="rounded-md border border-card-border px-3 py-2 text-sm"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || code.length !== 6}
            className="rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
          >
            {loading ? "Checking..." : "Confirm"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
