import { describe, expect, it } from "vitest";
import { cityAlertDomain, cityEmailAlertMatch, type CityContactRef } from "./index";

/** Inbound email alerts for City Pipeline contacts (pure): exact address first, then same .gov domain. */
describe("cityEmailAlertMatch", () => {
  const contacts: CityContactRef[] = [
    { email: "building@fontanaca.gov", name: "Fontana Building Department", city: "Fontana", city_id: 1 },
    { email: " Planning@RialtoCA.gov ", name: "Rialto Planning", city: "Rialto", city_id: 2 },
    { email: "hcd-desk@hcd.ca.gov", name: "HCD desk", city: "Fontana", city_id: 1 },
    { email: "advisor@hcd.ca.gov", name: "HCD advisor", city: "Colton", city_id: 3 },
    { email: "consultant@gmail.com", name: "Plan consultant", city: "Fontana", city_id: 1 },
  ];

  it("exact saved address wins, case and spaces ignored", () => {
    expect(cityEmailAlertMatch("BUILDING@fontanaca.gov ", contacts)).toEqual({ name: "Fontana Building Department", city: "Fontana", city_ids: [1], exact: true });
    expect(cityEmailAlertMatch("planning@rialtoca.gov", contacts)).toEqual({ name: "Rialto Planning", city: "Rialto", city_ids: [2], exact: true });
    expect(cityEmailAlertMatch("consultant@gmail.com", contacts)).toEqual({ name: "Plan consultant", city: "Fontana", city_ids: [1], exact: true });
  });

  it("a new sender at a saved .gov domain matches that city", () => {
    expect(cityEmailAlertMatch("jbaughman@fontanaca.gov", contacts)).toEqual({ name: null, city: "Fontana", city_ids: [1], exact: false });
  });

  it("a .gov domain saved on several cities names them all", () => {
    expect(cityEmailAlertMatch("someone@hcd.ca.gov", contacts)).toEqual({ name: null, city: "Fontana / Colton", city_ids: [1, 3], exact: false });
  });

  it("public and non-.gov domains never match by domain; unknown .gov domains don't either", () => {
    expect(cityEmailAlertMatch("other@gmail.com", contacts)).toBeNull();
    expect(cityEmailAlertMatch("x@fontanaca.gov.evil.com", contacts)).toBeNull();
    expect(cityEmailAlertMatch("x@uplandca.gov", contacts)).toBeNull();
    expect(cityEmailAlertMatch("", contacts)).toBeNull();
    expect(cityEmailAlertMatch("not-an-email", contacts)).toBeNull();
  });

  it("cityAlertDomain: only .gov", () => {
    expect(cityAlertDomain("A@FontanaCA.gov")).toBe("fontanaca.gov");
    expect(cityAlertDomain("a@city.org")).toBeNull();
    expect(cityAlertDomain("@fontanaca.gov")).toBeNull();
  });
});
