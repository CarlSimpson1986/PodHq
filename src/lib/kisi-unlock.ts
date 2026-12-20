import "server-only";

// Same as podhq-client's copy: keep the two in step.
// Opens a Kisi lock. A door system that errors, can't be reached or times
// out is tried once more while the member is still standing there. A refusal
// (4xx: bad key, unknown lock, too many requests) isn't retried, because the
// answer won't change. 10s comfortably covers a normal round trip.
const TIMEOUT_MS = 10000;
const RETRY_WAIT_MS = 1000;

export interface KisiResult {
  success: boolean;
  detail: string;
  // Opened, but only on the second try.
  healed: boolean;
}

async function tryOnce(lockId: number | string, apiKey: string): Promise<{ success: boolean; detail: string; retry: boolean }> {
  try {
    const res = await fetch(`https://api.kisi.io/locks/${lockId}/unlock`, {
      method: "POST",
      headers: {
        Authorization: `KISI-LOGIN ${apiKey}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return { success: true, detail: "200 OK", retry: false };
    return { success: false, detail: `${res.status} ${res.statusText}: ${await res.text()}`, retry: res.status >= 500 };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return {
      success: false,
      detail: timedOut ? "request timed out after 10s" : `request failed: ${err instanceof Error ? err.message : String(err)}`,
      retry: true,
    };
  }
}

export async function openKisiLock(lockId: number | string, apiKey: string): Promise<KisiResult> {
  const first = await tryOnce(lockId, apiKey);
  if (!first.retry) return { success: first.success, detail: first.detail, healed: false };

  await new Promise((resolve) => setTimeout(resolve, RETRY_WAIT_MS));
  const second = await tryOnce(lockId, apiKey);
  return {
    success: second.success,
    detail: second.success ? second.detail : `${second.detail} (first try: ${first.detail})`,
    healed: second.success,
  };
}
