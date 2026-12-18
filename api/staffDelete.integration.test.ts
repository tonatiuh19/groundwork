import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "./index";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "./testDbCleanup";

const hasDb = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);

/** Staff page: delete only people who never signed in and have no history (typed name, super admin); role fix. */
describe.runIf(hasDb)("staff delete + former staff", () => {
  const app = createServer();
  const db = createIntegrationTestPool();
  const prefix = `gwstaffdel-${Date.now()}-`;
  const em = (n: string) => `${prefix}${n}@example.com`;
  const ids: Record<string, number> = {};
  const cookies: Record<string, string> = {};
  const ins = async (sql: string, p: unknown[]) => Number(((await db.execute(sql, p as any[])) as any)[0].insertId);

  beforeAll(async () => {
    process.env.VITEST = "true";
    for (const [key, role, last] of [
      ["boss", "super_admin", "Boss"],
      ["agent", "agent", "Agent"],
      ["unused", "city_pipeline", "Unused"],
      ["used", "agent", "Used"],
      ["signedin", "agent", "Signedin"],
    ] as const) {
      ids[key] = await ins(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, ?, ?, ?, 'active')`, [em(key), `${prefix}${key}`, last, role]);
    }
    for (const key of ["boss", "agent"]) {
      const t = crypto.randomBytes(32).toString("hex");
      await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 HOUR)`, [ids[key], crypto.createHash("sha256").update(t).digest("hex")]);
      cookies[key] = `gw_admin_sid=${t}`;
    }
    // History: a client assigned to "used"; "signedin" has signed in before.
    await ins(`INSERT INTO clients (first_name, last_name, email, status, assigned_admin_id) VALUES (?, 'Client', ?, 'active', ?)`, [`${prefix}c`, em("client"), ids.used]);
    await db.execute(`UPDATE admins SET last_login_at = NOW() WHERE id = ?`, [ids.signedin]);
    await db.execute(`UPDATE admins SET status = 'suspended' WHERE id = ?`, [ids.unused]);
  });

  afterAll(async () => {
    try {
      await cleanupPortalFixturesByPrefix(db, prefix);
    } finally {
      await db.end();
    }
  });

  const name = (key: string) => `${prefix}${key} ${key[0].toUpperCase()}${key.slice(1)}`;

  it("lists can_delete only for never-signed-in staff with no history", async () => {
    const r = await request(app).get("/api/admin/staff").set("Cookie", cookies.boss).expect(200);
    const row = (key: string) => r.body.staff.find((s: { id: number }) => s.id === ids[key]);
    expect(row("unused")).toMatchObject({ status: "suspended", can_delete: true });
    expect(row("used").can_delete).toBe(false);
    expect(row("signedin").can_delete).toBe(false);
  });

  it("refuses: not a super admin, yourself, wrong name, history, signed in", async () => {
    const del = (key: string, confirm_name: string, cookie = cookies.boss) => request(app).delete(`/api/admin/staff/${ids[key]}`).set("Cookie", cookie).send({ confirm_name });
    expect((await del("unused", name("unused"), cookies.agent)).status).toBe(403);
    expect((await del("boss", name("boss"))).body.error).toBe("errors.cannotDeleteSelf");
    expect((await del("unused", "someone else")).body.error).toBe("validation.confirmStaffName");
    expect((await del("used", name("used"))).body.error).toBe("errors.staffHasHistory");
    expect((await del("signedin", name("signedin"))).body.error).toBe("errors.staffHasHistory");
  });

  it("deletes a never-used account (typed name, any case) and it's gone", async () => {
    await request(app).delete(`/api/admin/staff/${ids.unused}`).set("Cookie", cookies.boss).send({ confirm_name: `  ${name("unused").toUpperCase()} ` }).expect(200);
    const [[row]] = (await db.query(`SELECT id FROM admins WHERE id = ?`, [ids.unused])) as any;
    expect(row).toBeUndefined();
  });

  it("role can be changed to City Pipeline only", async () => {
    await request(app).patch(`/api/admin/staff/${ids.used}`).set("Cookie", cookies.boss).send({ role: "city_pipeline" }).expect(200);
    const [[row]] = (await db.query(`SELECT role FROM admins WHERE id = ?`, [ids.used])) as any;
    expect(row.role).toBe("city_pipeline");
  });
});
