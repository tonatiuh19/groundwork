import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { __testClearEmailDryRuns, __testGetEmailDryRuns, __testSetGraphApi, createServer } from "./index";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "./testDbCleanup";
import { makeFakeGraph } from "./testFakeGraph";

const hasDb = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);

/**
 * City Pipeline-only staff (outside architect) given a mailbox: city threads + shared folders only, reply only
 * to people on the thread or city contacts, bell + email alert (never a text). Fake Graph, never Microsoft.
 */
describe.runIf(hasDb)("scoped Mail access for City Pipeline-only staff", () => {
  const app = createServer();
  const db = createIntegrationTestPool();
  const stamp = Date.now();
  const prefix = `gwmailscope-${stamp}-`;
  const em = (n: string) => `${prefix}${n}@example.com`;
  const gov = `gwmailscope${stamp}.gov`;
  const graph = makeFakeGraph([]);
  const cookies: Record<string, string> = {};
  const ids: Record<string, number> = {};
  const ins = async (sql: string, p: unknown[]) => Number(((await db.execute(sql, p as any[])) as any)[0].insertId);
  const one = async (sql: string, p: unknown[]) => ((await db.query(sql, p as any[])) as any)[0][0];
  const box = em("info");
  let mailboxId = 0;
  let cityId = 0;
  let folderId = 0;
  // Replies rename a thread ("RE: …"), so match the end of the subject.
  const thread = async (subject: string) => Number((await one(`SELECT id FROM mail_threads WHERE mailbox_id = ? AND subject LIKE ? ORDER BY id LIMIT 1`, [mailboxId, `%${subject}`])).id);

  beforeAll(async () => {
    process.env.VITEST = "true";
    __testSetGraphApi(graph.fn);
    for (const [key, role] of [["admin", "admin"], ["architect", "city_pipeline"]] as const) {
      ids[key] = await ins(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, ?, 'Scope', ?, 'active')`, [em(key), key, role]);
      const t = crypto.randomBytes(32).toString("hex");
      await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 HOUR)`, [ids[key], crypto.createHash("sha256").update(t).digest("hex")]);
      cookies[key] = `gw_admin_sid=${t}`;
    }
    graph.addMailbox(box);
    // A personal mailbox (like info@, owned by Daniel); created an hour ago so new mail isn't the first backfill.
    mailboxId = await ins(`INSERT INTO mailboxes (email, kind, owner_admin_id, created_by_admin_id, created_at) VALUES (?, 'personal', ?, ?, NOW() - INTERVAL 1 HOUR)`, [box, ids.admin, ids.admin]);
    cityId = await ins(`INSERT INTO service_cities (name, active, pipeline_stage) VALUES (?, 0, 'target')`, [`${prefix}Fontana`]);
    await ins(`INSERT INTO city_contacts (city_id, kind, name, email) VALUES (?, 'building', 'Building Desk', ?)`, [cityId, `building@${gov}`]);
  });

  afterAll(async () => {
    __testSetGraphApi(null);
    try {
      await cleanupPortalFixturesByPrefix(db, prefix);
    } finally {
      await db.end();
    }
  });

  it("an admin shares the mailbox with the architect plus one folder; the architect sees only city mail + that folder", async () => {
    const f = await request(app).post("/api/admin/mail/folders").set("Cookie", cookies.admin).send({ mailbox_id: mailboxId, name: "Submissions" }).expect(201);
    folderId = f.body.folders.find((x: { name: string }) => x.name === "Submissions").id;
    await request(app).post("/api/admin/mail/folders").set("Cookie", cookies.admin).send({ mailbox_id: mailboxId, name: "Private" }).expect(201);
    await request(app)
      .patch(`/api/admin/mail/mailboxes/${mailboxId}`)
      .set("Cookie", cookies.admin)
      .send({ access: [{ admin_id: ids.architect, can_send: true, folder_ids: [folderId, 999999999] }] })
      .expect(200);
    const managed = await request(app).get("/api/admin/mail/mailboxes").set("Cookie", cookies.admin).expect(200);
    const entry = managed.body.mailboxes.find((m: { id: number }) => m.id === mailboxId).access[0];
    expect(entry).toMatchObject({ admin_id: ids.architect, scoped: true, folder_ids: [folderId] });

    __testClearEmailDryRuns();
    const bellsBefore = (await one(`SELECT COUNT(*) n FROM admin_notifications WHERE admin_id = ?`, [ids.architect])).n;
    graph.receive(box, { from: `newchecker@${gov}`, fromName: "Pat Checker", subject: `${prefix}Plan check` });
    graph.receive(box, { from: em("homeowner"), subject: `${prefix}My loan` });
    graph.receive(box, { from: em("drafter"), subject: `${prefix}Filed set` });
    await request(app).post(`/api/admin/mail/mailboxes/${mailboxId}/sync`).set("Cookie", cookies.admin).expect(200);
    const city = await thread(`${prefix}Plan check`);
    const privateT = await thread(`${prefix}My loan`);
    const filed = await thread(`${prefix}Filed set`);
    await request(app).post(`/api/admin/mail/threads/${filed}/move`).set("Cookie", cookies.admin).send({ folder_id: folderId }).expect(200);

    // Alert: bell + email notice for the city email only (the homeowner and the not-yet-filed one aren't theirs).
    const bells = (await one(`SELECT COUNT(*) n FROM admin_notifications WHERE admin_id = ? AND event_key = 'inbound_email'`, [ids.architect])).n - bellsBefore;
    expect(bells).toBe(1);
    const mails = __testGetEmailDryRuns().filter((m) => [m.to].flat().includes(em("architect")));
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toContain("Pat Checker");
    expect(mails[0].html).not.toContain("Plan check");

    const status = await request(app).get("/api/admin/mail/status").set("Cookie", cookies.architect).expect(200);
    expect(status.body).toMatchObject({ scoped: true, can_manage: false, oauth_enabled: false });
    expect(status.body.mailboxes.map((m: { id: number }) => m.id)).toEqual([mailboxId]);
    const list = await request(app).get("/api/admin/mail/threads").query({ folder: "all" }).set("Cookie", cookies.architect).expect(200);
    const seen = list.body.threads.map((x: { id: number }) => x.id);
    expect(seen).toEqual(expect.arrayContaining([city, filed]));
    expect(seen).not.toContain(privateT);
    await request(app).get(`/api/admin/mail/threads/${city}`).set("Cookie", cookies.architect).expect(200);
    expect((await request(app).get(`/api/admin/mail/threads/${privateT}`).set("Cookie", cookies.architect)).status).toBe(404);
    const msg = await one(`SELECT id FROM mail_messages WHERE thread_id = ?`, [privateT]);
    expect((await request(app).get(`/api/admin/mail/messages/${msg.id}/attachments`).set("Cookie", cookies.architect)).status).toBe(404);
    const folders = await request(app).get("/api/admin/mail/folders").query({ mailbox_id: mailboxId }).set("Cookie", cookies.architect).expect(200);
    expect(folders.body.folders.map((x: { name: string }) => x.name)).toEqual(["Submissions"]);

    // City page → Emails: staff and the architect both see the city thread.
    for (const who of ["admin", "architect"]) {
      const r = await request(app).get(`/api/admin/city-pipeline/${cityId}/emails`).set("Cookie", cookies[who]).expect(200);
      expect(r.body.threads.map((x: { id: number }) => x.id)).toEqual([city]);
    }
  });

  it("the architect replies on a city thread only, to people on it or city contacts, signed as themselves", async () => {
    const city = await thread(`${prefix}Plan check`);
    const privateT = await thread(`${prefix}My loan`);
    const src = await one(`SELECT id FROM mail_messages WHERE thread_id = ? ORDER BY id LIMIT 1`, [city]);
    const privSrc = await one(`SELECT id FROM mail_messages WHERE thread_id = ? ORDER BY id LIMIT 1`, [privateT]);
    const send = (body: Record<string, unknown>) => request(app).post("/api/admin/mail/send").set("Cookie", cookies.architect).send({ mailbox_id: mailboxId, html: "<p>Corrected set attached.</p>", ...body });
    expect((await send({ to: ["someone@example.com"], subject: "Hi" })).body.error).toBe("errors.mailReplyOnly");
    expect((await send({ forward_message_id: src.id, to: [em("friend")] })).body.error).toBe("errors.mailReplyOnly");
    expect((await send({ reply_to_message_id: privSrc.id, to: [em("homeowner")] })).status).toBe(404);
    expect((await send({ reply_to_message_id: src.id, to: [`newchecker@${gov}`], cc: [em("outsider")] })).body.error).toBe("errors.mailRecipientNotAllowed");
    const ok = await send({ reply_to_message_id: src.id, to: [`newchecker@${gov}`], cc: [`building@${gov}`] }).expect(201);
    expect(ok.body.thread_id).toBe(city);
    const sent = await one(`SELECT sent_by_admin_id FROM mail_messages WHERE thread_id = ? AND direction = 'outbound' ORDER BY id DESC LIMIT 1`, [city]);
    expect(Number(sent.sent_by_admin_id)).toBe(ids.architect);
  });

  it("the architect can mark read but never archive, move, delete or organize", async () => {
    const city = await thread(`${prefix}Plan check`);
    await request(app).patch(`/api/admin/mail/threads/${city}`).set("Cookie", cookies.architect).send({ unread: true }).expect(200);
    expect((await request(app).patch(`/api/admin/mail/threads/${city}`).set("Cookie", cookies.architect).send({ archived: true })).status).toBe(403);
    expect((await request(app).post(`/api/admin/mail/threads/${city}/move`).set("Cookie", cookies.architect).send({ folder_id: folderId })).status).toBe(403);
    expect((await request(app).delete(`/api/admin/mail/threads/${city}`).set("Cookie", cookies.architect).send({ confirm: true })).status).toBe(403);
    expect((await request(app).post("/api/admin/mail/folders").set("Cookie", cookies.architect).send({ mailbox_id: mailboxId, name: "Mine" })).status).toBe(403);
    expect((await request(app).get("/api/admin/mail/rules").query({ mailbox_id: mailboxId }).set("Cookie", cookies.architect)).status).toBe(403);
    expect((await request(app).get("/api/admin/mail/last-email").query({ email: "x@example.com" }).set("Cookie", cookies.architect)).status).toBe(403);
  });
});
