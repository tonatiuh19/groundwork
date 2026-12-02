/** Deploy "what's new" release notes helpers (scripts/releaseNotes.ts). */
import { describe, expect, it } from "vitest";
import { fallbackReleaseNotes, meaningfulFiles, sanitizeReleaseNotes } from "../scripts/releaseNotes";

describe("release notes helpers", () => {
  it("drops tests, migrations, samples, docs, scripts", () => {
    expect(
      meaningfulFiles(["api/index.ts", "api/x.test.ts", "client/a.spec.tsx", "database/migrations/1.sql", "samples/x.pdf", "README.md", "scripts/a.ts", "client/pages/A.tsx", "api/index.ts"]),
    ).toEqual(["api/index.ts", "client/pages/A.tsx"]);
  });
  it("fallback lists commits under the version header", () => {
    const t = fallbackReleaseNotes("1.2.3", { commits: ["feat: a"] });
    expect(t).toMatch(/Version 1\.2\.3 is live/);
    expect(t).toMatch(/• feat: a/);
  });
});

describe("sanitizeReleaseNotes", () => {
  it("strips model-added titles, dates and separators, keeps area headings and bullets", () => {
    const raw = [
      ":rocket: *Optimum Financial Group — Release Notes · September 30, 2026*",
      "---",
      "*:bar_chart: Credit Analysis*",
      "• Charge cards no longer count toward utilization",
      "",
      "",
      "",
      "*Funding*",
      "• Underwriters can request documents",
    ].join("\n");
    expect(sanitizeReleaseNotes(raw)).toBe(
      "*:bar_chart: Credit Analysis*\n• Charge cards no longer count toward utilization\n\n*Funding*\n• Underwriters can request documents",
    );
  });
});
