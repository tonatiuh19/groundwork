import "dotenv/config";
import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "./testDbCleanup";

const hasDb = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);

/**
 * Company phone / address (Settings → Email signatures, super admins): changing them changes what the site
 * and emails show; they can't be blanked. Settings writes stay in Vitest's in-memory settings.
 */
describe.skipIf(!hasDb)("company contact settings (integration)", () => {
  const app = createServer();
  const db = createIntegrationTestPool();
  const prefix = `gwcompany-${Date.now()}-`;
  let cookie = "";
  let agentCookie = "";
  const admin = async (role: string) => {
    const id = Number(((await db.execute(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, 'Co', 'Test', ?, 'active')`, [`${prefix}${role}@example.com`, role])) as any)[0].insertId);
    const t = crypto.randomBytes(32).toString("hex");
    await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 HOUR)`, [id, crypto.createHash("sha256").update(t).digest("hex")]);
    return `gw_admin_sid=${t}`;
  };
  beforeAll(async () => {
    process.env.VITEST = "true";
    cookie = await admin("super_admin");
    agentCookie = await admin("agent");
  });
  afterAll(async () => {
    try {
      await cleanupPortalFixturesByPrefix(db, prefix);
    } finally {
      await db.end();
    }
  });

  it("only super admins change it; blanks are refused; the public site follows", async () => {
    const body = (phone: string, address: string) => ({ legal_en: "", legal_es: "", banner_on: false, banner_image_url: "", banner_link_url: "", banner_alt: "", default_design: "", office_phone: phone, office_address: address });
    await request(app).put("/api/admin/settings/email-signature").set("Cookie", agentCookie).send(body("(555) 555-0100", "1 Test St, Irvine, CA 92618")).expect(403);
    expect((await request(app).put("/api/admin/settings/email-signature").set("Cookie", cookie).send(body("", "2717 W Coast Hwy")).expect(400)).body.error).toBe("validation.officePhoneRequired");
    expect((await request(app).put("/api/admin/settings/email-signature").set("Cookie", cookie).send(body("(866) 864-7506", "")).expect(400)).body.error).toBe("validation.officeAddressRequired");
    await request(app).put("/api/admin/settings/email-signature").set("Cookie", cookie).send(body("(555) 555-0100", "1 Test St, Irvine, CA 92618")).expect(200);
    expect((await request(app).get("/api/public/company").expect(200)).body).toMatchObject({ phone: "(555) 555-0100", phone_tel: "+15555550100", address: "1 Test St, Irvine, CA 92618" });
    // Put the test value back (in-memory settings only, but other tests in this file read it).
    await request(app).put("/api/admin/settings/email-signature").set("Cookie", cookie).send(body("(866) 864-7506", "2717 W Coast Hwy Ste C, Newport Beach, CA 92663")).expect(200);
  });
});
