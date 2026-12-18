// Asks for an authenticator code before a sensitive action when this login
// skipped it on a trusted device. StepUpDialog (mounted in AppShell)
// registers the prompt; requireMfaCode is the server-side enforcement.
export const MFA_CODE_REQUIRED = "mfa_code_required";

type StepUpPrompt = () => Promise<boolean>;

let prompt: StepUpPrompt | null = null;

export function setStepUpPrompt(next: StepUpPrompt | null): void {
  prompt = next;
}

/** fetch, plus: if the server wants a code, ask for it and retry once. */
export async function stepUpFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.status !== 403 || !prompt) return res;
  const body: { status?: string } | null = await res.clone().json().catch(() => null);
  if (body?.status !== MFA_CODE_REQUIRED) return res;
  return (await prompt()) ? fetch(url, init) : res;
}
