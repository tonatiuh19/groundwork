import { describe, expect, it } from "vitest";
import { mailFolderTree, mailRuleMatches, type MailRuleConditions, type MailRuleMessage } from "./index";

/** Mail folders + CRM rules (pure): folder paths for pickers, and which rule files an email. */
describe("mailFolderTree", () => {
  it("builds paths under Inbox (unknown parent = top), sorted by path, with depth", () => {
    const tree = mailFolderTree([
      { id: 3, graph_id: "f-fontana", parent_graph_id: "f-cities", name: "Fontana" },
      { id: 1, graph_id: "f-cities", parent_graph_id: "inbox-id", name: "Cities" },
      { id: 4, graph_id: "f-plans", parent_graph_id: "f-fontana", name: "Plans" },
      { id: 2, graph_id: "f-archive", parent_graph_id: "root-id", name: "archive 2025" },
      { id: 5, graph_id: "f-colton", parent_graph_id: "f-cities", name: "Colton" },
    ]);
    expect(tree.map((f) => f.path.join(" › "))).toEqual(["archive 2025", "Cities", "Cities › Colton", "Cities › Fontana", "Cities › Fontana › Plans"]);
    expect(tree.find((f) => f.id === 4)).toMatchObject({ parent_id: 3, depth: 3 });
    expect(tree.find((f) => f.id === 1)).toMatchObject({ parent_id: null, depth: 1 });
  });

  it("never loops on a broken parent chain", () => {
    const tree = mailFolderTree([
      { id: 1, graph_id: "a", parent_graph_id: "b", name: "A" },
      { id: 2, graph_id: "b", parent_graph_id: "a", name: "B" },
      { id: 3, graph_id: "c", parent_graph_id: "c", name: "Self" },
    ]);
    expect(tree).toHaveLength(3);
    expect(tree.find((f) => f.id === 3)).toMatchObject({ parent_id: null, depth: 1 });
    for (const f of tree) expect(f.depth).toBeLessThanOrEqual(11);
  });
});

describe("mailRuleMatches", () => {
  const rule = (r: Partial<MailRuleConditions>): MailRuleConditions => ({ from_contains: null, subject_contains: null, person_kind: null, city_id: null, ...r });
  const msg = (m: Partial<MailRuleMessage>): MailRuleMessage => ({ from_email: "building@fontanaca.gov", from_name: "Building", subject: "Re: ADUPA26-00021 Corrections", match_kind: null, city_ids: [], ...m });

  it("from / subject contain, case-insensitive; every set condition must hold", () => {
    expect(mailRuleMatches(rule({ from_contains: "FONTANACA" }), msg({}))).toBe(true);
    expect(mailRuleMatches(rule({ subject_contains: "adupa26" }), msg({}))).toBe(true);
    expect(mailRuleMatches(rule({ from_contains: "fontanaca", subject_contains: "permit" }), msg({}))).toBe(false);
  });

  it("CRM kinds", () => {
    expect(mailRuleMatches(rule({ person_kind: "any_crm" }), msg({ match_kind: "client" }))).toBe(true);
    expect(mailRuleMatches(rule({ person_kind: "any_crm" }), msg({}))).toBe(false);
    expect(mailRuleMatches(rule({ person_kind: "affiliate" }), msg({ match_kind: "client" }))).toBe(false);
  });

  it("city contacts: any city, or one city only", () => {
    expect(mailRuleMatches(rule({ person_kind: "city_contact" }), msg({ city_ids: [1] }))).toBe(true);
    expect(mailRuleMatches(rule({ person_kind: "city_contact" }), msg({}))).toBe(false);
    expect(mailRuleMatches(rule({ person_kind: "city_contact", city_id: 1 }), msg({ city_ids: [1, 3] }))).toBe(true);
    expect(mailRuleMatches(rule({ person_kind: "city_contact", city_id: 2 }), msg({ city_ids: [1, 3] }))).toBe(false);
    // A CRM person who isn't a city contact never matches a city rule.
    expect(mailRuleMatches(rule({ person_kind: "city_contact" }), msg({ match_kind: "contact" }))).toBe(false);
  });
});
