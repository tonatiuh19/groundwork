import { describe, expect, it } from "vitest";
import request from "supertest";
import { createServer, tplPartnerEmail } from "./index";

/** Company phone + address come from Settings (office_phone / office_address), never from code. */
describe("company contact details", () => {
  it("public endpoint returns the settings, with a tel: target", async () => {
    const r = await request(createServer()).get("/api/public/company").expect(200);
    expect(r.body).toMatchObject({ phone: "(866) 864-7506", phone_tel: "+18668647506", address: "2717 W Coast Hwy Ste C, Newport Beach, CA 92663" });
  });
  it("emails read the setting", () => {
    const html = tplPartnerEmail({ lang: "es", subject: "s", kicker: "k", headline: "h", intro: "i", cta: { url: "https://x.com", label: "go" } }).html;
    expect(html).toContain("(866) 864-7506");
  });
});
