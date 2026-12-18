import { describe, expect, it } from "vitest";
import { selectedGymCookie } from "./selected-gym";

describe("selectedGymCookie", () => {
  it("stores the encoded gym name for every page", () => {
    const cookie = selectedGymCookie("Kingston upon Thames", true);
    expect(cookie).toContain("podhq_selected_gym=Kingston%20upon%20Thames; path=/;");
    expect(cookie).toContain("; secure");
  });

  it("clears the choice for All gyms", () => {
    expect(selectedGymCookie(null, false)).toBe("podhq_selected_gym=; path=/; max-age=0; samesite=lax");
  });
});
