import { afterEach, describe, expect, it, vi } from "vitest";
import { isAuthorizedCronRequest } from "./cron-auth";

const call = (authorization?: string) =>
  isAuthorizedCronRequest(new Request("https://x.test", { headers: authorization ? { authorization } : {} }));

afterEach(() => vi.unstubAllEnvs());

describe("isAuthorizedCronRequest", () => {
  it("accepts only the right secret", () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect(call("Bearer s3cret")).toBe(true);
    expect(call("Bearer wrong!")).toBe(false);
    expect(call()).toBe(false);
  });

  it("refuses everyone when the secret isn't set", () => {
    vi.stubEnv("CRON_SECRET", "");
    expect(call("Bearer undefined")).toBe(false);
    expect(call("Bearer ")).toBe(false);
  });
});
