import { afterEach, describe, expect, it, vi } from "vitest";
import { MFA_CODE_REQUIRED, setStepUpPrompt, stepUpFetch } from "./step-up";

const needsCode = () => new Response(JSON.stringify({ status: MFA_CODE_REQUIRED }), { status: 403 });
const ok = () => new Response(JSON.stringify({ status: "ok" }));

afterEach(() => {
  setStepUpPrompt(null);
  vi.unstubAllGlobals();
});

describe("stepUpFetch", () => {
  it("asks for a code and retries the same request", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(needsCode()).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    setStepUpPrompt(async () => true);
    const init = { method: "POST", body: "{}" };
    expect((await stepUpFetch("/x", init)).status).toBe(200);
    expect(fetchMock.mock.calls).toEqual([["/x", init], ["/x", init]]);
  });

  it("does not retry when the prompt is cancelled", async () => {
    const fetchMock = vi.fn().mockResolvedValue(needsCode());
    vi.stubGlobal("fetch", fetchMock);
    setStepUpPrompt(async () => false);
    expect((await (await stepUpFetch("/x")).json()).status).toBe(MFA_CODE_REQUIRED);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves other 403s alone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "error" }), { status: 403 })));
    const prompt = vi.fn();
    setStepUpPrompt(prompt);
    await stepUpFetch("/x");
    expect(prompt).not.toHaveBeenCalled();
  });
});
