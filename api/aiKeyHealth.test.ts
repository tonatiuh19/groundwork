import { describe, expect, it } from "vitest";
import { aiKeyStatusFromError } from "./index";

/** AI key health (pure): a revoked / wrong key is told apart from a passing outage. */
describe("aiKeyStatusFromError", () => {
  it("401 / 403 from Anthropic = invalid key", () => {
    expect(aiKeyStatusFromError({ status: 401 })).toBe("invalid");
    expect(aiKeyStatusFromError({ status: 403 })).toBe("invalid");
  });
  it("anything else is a temporary error", () => {
    expect(aiKeyStatusFromError({ status: 529 })).toBe("error");
    expect(aiKeyStatusFromError(new Error("network"))).toBe("error");
  });
});
