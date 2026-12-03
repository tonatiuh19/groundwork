import { describe, expect, it } from "vitest";
import { mailUploadPathOk, uploadChunkRanges } from "./index";

describe("uploadChunkRanges", () => {
  it("covers every byte once in 320 KiB-multiple chunks", () => {
    const size = 7 * 1024 * 1024 + 5;
    const r = uploadChunkRanges(size);
    expect(r[0][0]).toBe(0);
    expect(r[r.length - 1][1]).toBe(size - 1);
    for (let i = 1; i < r.length; i++) expect(r[i][0]).toBe(r[i - 1][1] + 1);
    for (const [s, e] of r.slice(0, -1)) expect((e - s + 1) % (320 * 1024)).toBe(0);
  });
  it("handles tiny and empty files", () => {
    expect(uploadChunkRanges(10)).toEqual([[0, 9]]);
    expect(uploadChunkRanges(0)).toEqual([]);
  });
});

describe("mailUploadPathOk", () => {
  it("only accepts the sender's own upload folder", () => {
    expect(mailUploadPathOk("mail-att/7/123-ab/plan.pdf", 7)).toBe(true);
    expect(mailUploadPathOk("mail-att/8/123-ab/plan.pdf", 7)).toBe(false);
    expect(mailUploadPathOk("city-docs/1/x.pdf", 7)).toBe(false);
    expect(mailUploadPathOk("mail-att/7/../8/x.pdf", 7)).toBe(false);
    expect(mailUploadPathOk("mail-att/7/a b.pdf", 7)).toBe(false);
  });
});
