import { describe, expect, it } from "vitest";
import { cleanSigFields, formatSigPhone, renderEmailSignature, SIG_DESIGNS, splitAddressLines, type SigInput } from "./index";

/** Email signature rendering (pure): safe output, every design, short vs full, extras only on full. */
const base: SigInput = {
  design: "classic",
  variant: "full",
  lang: "en",
  name: "Daniel <b>Carrillo</b>",
  title: "Founder",
  phone: "+19515550123",
  officePhone: "8668647506",
  address: "2717 W Coast Hwy, Ste C, Newport Beach, CA 92663",
  email: "daniel@example.com",
  website: "https://groundworkcapitalgroup.com",
  photoUrl: "https://cdn.example.com/p.jpg",
  logoUrl: "https://www.groundworkcapitalgroup.com/logos/groundwork-logo.png",
  bookingUrl: "https://www.groundworkcapitalgroup.com/book/groundwork",
  social: { linkedin: "https://linkedin.com/in/x", instagram: "javascript:alert(1)" },
  legal: "Confidential.",
  banner: { imageUrl: "https://cdn.example.com/b.png", linkUrl: "https://www.groundworkcapitalgroup.com/events", alt: "Next event" },
};

describe("renderEmailSignature", () => {
  it("escapes text and drops non-https links", () => {
    const html = renderEmailSignature(base);
    expect(html).toContain("Daniel &lt;b&gt;Carrillo&lt;/b&gt;");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="tel:9515550123"');
    expect(html).toContain("Book a call");
  });
  it("every design renders the name, booking button and extras", () => {
    for (const design of SIG_DESIGNS) {
      const html = renderEmailSignature({ ...base, design });
      expect(html).toContain("Daniel");
      expect(html).toContain("/book/groundwork");
      expect(html).toContain("Confidential.");
      expect(html).toContain("b.png");
    }
  });
  it("short version: one compact block, no banner, no legal line", () => {
    const html = renderEmailSignature({ ...base, variant: "short" });
    expect(html).toContain("Founder");
    expect(html).not.toContain("b.png");
    expect(html).not.toContain("Confidential.");
  });
  it("Spanish button label", () => {
    expect(renderEmailSignature({ ...base, lang: "es" })).toContain("Agendar una llamada");
  });
});

describe("phones and address", () => {
  it("formats US numbers, labels Office / Mobile, links the address to Maps (full only)", () => {
    expect(formatSigPhone("+13237180001")).toBe("(323) 718-0001");
    expect(formatSigPhone("+52 55 1234 5678")).toBe("+52 55 1234 5678");
    const html = renderEmailSignature(base);
    expect(html).toContain("(866) 864-7506");
    expect(html).toContain("(951) 555-0123");
    expect(html).toContain(">Direct<");
    expect(html).toContain("2717 W Coast Hwy, Ste C<br>Newport Beach, CA 92663");
    expect(html).toContain(">Mobile<");
    expect(html).toContain("google.com/maps/search");
    expect(renderEmailSignature({ ...base, lang: "es" })).toContain(">Directo<");
    const short = renderEmailSignature({ ...base, variant: "short" });
    expect(short).not.toContain("Newport Beach");
    expect(short).toContain("(951) 555-0123");
  });
});

describe("splitAddressLines", () => {
  it("puts City, ST ZIP on its own line; anything else stays one line", () => {
    expect(splitAddressLines("2717 W Coast Hwy Ste C, Newport Beach, CA 92663")).toEqual(["2717 W Coast Hwy Ste C", "Newport Beach, CA 92663"]);
    expect(splitAddressLines("1 Main St")).toEqual(["1 Main St"]);
    expect(splitAddressLines("")).toEqual([]);
  });
});

describe("cleanSigFields", () => {
  it("keeps https links only, trims, and defaults the toggles", () => {
    const f = cleanSigFields({ website: "http://x.com", linkedin: "https://l.in/x", title_en: "  Owner  ", show_photo: "yes" });
    expect(f).toMatchObject({ website: "", linkedin: "https://l.in/x", title_en: "Owner", show_photo: false, show_logo: true, show_booking: true });
  });
});
