import "dotenv/config";
import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "./testDbCleanup";

const hasDb = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);

/**
 * City Pipeline-only staff (outside architect): sees the pipeline and documents, logs activity, but can't
 * change a city, can't delete others' activity / documents, and every other admin route is closed.
 */
describe.skipIf(!hasDb)("City Pipeline-only role (integration)", () => {
  const app = createServer();
  const db = createIntegrationTestPool();
  const prefix = `gwcityrole-${Date.now()}-`;
  const em = (n: string) => `${prefix}${n}@example.com`;
  const ins = async (sql: string, p: unknown[]) => Number(((await db.execute(sql, p as any[])) as any)[0].insertId);
  const cookie = async (id: number) => {
    const t = crypto.randomBytes(32).toString("hex");
    await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 HOUR)`, [id, crypto.createHash("sha256").update(t).digest("hex")]);
    return `gw_admin_sid=${t}`;
  };
  let cityId = 0;
  let archId = 0;
  let adminId = 0;
  let arch = "";

  beforeAll(async () => {
    process.env.VITEST = "true";
    archId = await ins(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, 'Arq', 'Test', 'city_pipeline', 'active')`, [em("arch")]);
    adminId = await ins(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, 'Ad', 'Test', 'admin', 'active')`, [em("admin")]);
    cityId = await ins(`INSERT INTO service_cities (name, active) VALUES (?, 0)`, [`${prefix}City`]);
    arch = await cookie(archId);
  });

  afterAll(async () => {
    try {
      await db.execute(`DELETE FROM service_cities WHERE id = ?`, [cityId]);
      await cleanupPortalFixturesByPrefix(db, prefix);
    } finally {
      await db.end();
    }
  });

  it("sees the city, logs activity, can't change the city or reach anything else", async () => {
    const d = (await request(app).get(`/api/admin/city-pipeline/${cityId}`).set("Cookie", arch).expect(200)).body;
    expect(d.can_manage).toBe(false);
    expect(d.documents).toEqual([]);
    await request(app).patch(`/api/admin/city-pipeline/${cityId}`).set("Cookie", arch).send({ pipeline_stage: "meeting" }).expect(403);
    await request(app).get(`/api/admin/clients`).set("Cookie", arch).expect(403);
    await request(app).get(`/api/admin/affiliates`).set("Cookie", arch).expect(403);
    const after = (await request(app).post(`/api/admin/city-pipeline/${cityId}/activities`).set("Cookie", arch).send({ activity_type: "call", summary: `${prefix}called planning` }).expect(201)).body;
    expect(after.activities[0]).toMatchObject({ mine: true });
  });

  it("can't delete another person's activity or document", async () => {
    const actId = await ins(`INSERT INTO city_activities (city_id, admin_id, occurred_on, activity_type, summary) VALUES (?, ?, CURDATE(), 'call', ?)`, [cityId, adminId, `${prefix}admin note`]);
    await request(app).delete(`/api/admin/city-pipeline/${cityId}/activities/${actId}`).set("Cookie", arch).expect(404);
    const docId = await ins(
      `INSERT INTO city_documents (city_id, doc_type, title, blob_pathname, file_name, content_type, size_bytes, uploaded_by_admin_id) VALUES (?, 'plans', ?, ?, 'p.pdf', 'application/pdf', 10, ?)`,
      [cityId, `${prefix}plans`, `city-docs/${cityId}/${prefix}x.pdf`, adminId],
    );
    const d = (await request(app).get(`/api/admin/city-pipeline/${cityId}`).set("Cookie", arch).expect(200)).body;
    expect(d.documents[0]).toMatchObject({ id: docId, can_delete: false });
    await request(app).delete(`/api/admin/city-pipeline/${cityId}/documents/${docId}`).set("Cookie", arch).expect(403);
  });
});
