import { describe, expect, it } from "vitest";
import { safeNext, withNext } from "./safe-next";

describe("safeNext", () => {
  it("allows the open-door page and the password page", () => {
    expect(safeNext("/pods/open-door/12")).toBe("/pods/open-door/12");
    expect(safeNext("/login/set-password")).toBe("/login/set-password");
    expect(withNext("/login", "/pods/open-door/12")).toBe("/login?next=%2Fpods%2Fopen-door%2F12");
    expect(withNext("/login", null)).toBe("/login");
  });

  it.each(["https://evil.test", "//evil.test/pods/open-door/1", "/pods/open-door/1/../../x", "/pods/open-door/1?x=1", "/pods/open-door/1\n", "/admin", "", null])(
    "refuses %s",
    (value) => expect(safeNext(value)).toBeNull()
  );
});
