import { describe, expect, it } from "vitest";
import { cityMailLikePatterns, expandMailFolderGrants, tplScopedMailNotice } from "./index";

/** City Pipeline-only Mail scope (pure): which threads count as city mail, which folders a grant covers. */
describe("cityMailLikePatterns", () => {
  it("matches a .gov contact's whole domain and other contacts exactly", () => {
    expect(cityMailLikePatterns([" Building@FontanaCA.gov ", "consultant@gmail.com", null, "", "nope"])).toEqual(['%@fontanaca.gov"%', '%"consultant@gmail.com"%']);
  });
  it("one pattern per domain and escapes LIKE wildcards", () => {
    expect(cityMailLikePatterns(["a@x.gov", "b@x.gov", "plan_checker@my%firm.com"])).toEqual(['%@x.gov"%', '%"plan\\_checker@my\\%firm.com"%']);
  });
  it("the closing quote pins the domain (no fontanaca.gov.evil.com or subdomain look-alikes)", () => {
    const [p] = cityMailLikePatterns(["building@fontanaca.gov"]);
    const like = (s: string) => new RegExp(`^${p.replace(/%/g, ".*").replace(/\\/g, "")}$`).test(s);
    expect(like('[{"email": "new@fontanaca.gov", "name": null}]')).toBe(true);
    expect(like('[{"email": "x@fontanaca.gov.evil.com", "name": null}]')).toBe(false);
    expect(like('[{"email": "x@notfontanaca.gov", "name": null}]')).toBe(false);
  });
});

describe("expandMailFolderGrants", () => {
  const folders = [
    { id: 1, graph_id: "g1", parent_graph_id: "inbox" },
    { id: 2, graph_id: "g2", parent_graph_id: "g1" },
    { id: 3, graph_id: "g3", parent_graph_id: "g2" },
    { id: 4, graph_id: "g4", parent_graph_id: "inbox" },
  ];
  it("includes every subfolder of a picked folder", () => {
    expect(expandMailFolderGrants([1], folders).sort()).toEqual([1, 2, 3]);
    expect(expandMailFolderGrants([2], folders).sort()).toEqual([2, 3]);
  });
  it("drops folders that aren't in this mailbox", () => {
    expect(expandMailFolderGrants([4, 99], folders)).toEqual([4]);
    expect(expandMailFolderGrants([], folders)).toEqual([]);
  });
});

describe("tplScopedMailNotice", () => {
  it("names the sender and links to the email, never its content, in both languages", () => {
    for (const lang of ["en", "es"] as const) {
      const t = tplScopedMailNotice({ lang, who: "Fontana Building Department (Fontana)", mailbox: "info@groundworkcapitalgroup.com", link: "https://x.test/admin/mail?thread=7" });
      expect(t.subject).toContain("Fontana Building Department");
      expect(t.html).toContain("https://x.test/admin/mail?thread=7");
      expect(t.subject).not.toContain(" — ");
      expect(t.html).not.toContain(" — ");
    }
  });
});
