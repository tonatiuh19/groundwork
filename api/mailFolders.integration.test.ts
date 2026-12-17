import crypto from "crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { __testSetGraphApi, createServer } from "./index";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "./testDbCleanup";
import { makeFakeGraph } from "./testFakeGraph";

const hasDb = Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);

/** Mail folders and rules (split from mailSync so the two run in parallel). Fake Graph, never Microsoft. */
describe.runIf(hasDb)("mail folders and rules (Microsoft 365, fake Graph)", () => {
  const app = createServer();
  const db = createIntegrationTestPool();
  const stamp = Date.now();
  const prefix = `gwmailf-${stamp}-`;
  const em = (n: string) => `${prefix}${n}@example.com`;
  const graph = makeFakeGraph([]);
  const cookies: Record<string, string> = {};
  const adminIds: Record<string, number> = {};
  const ins = async (sql: string, p: unknown[]) => Number(((await db.execute(sql, p as any[])) as any)[0].insertId);
  const one = async (sql: string, p: unknown[]) => ((await db.query(sql, p as any[])) as any)[0][0];
  const prevDomains = process.env.MAIL_ALLOWED_DOMAINS;

  beforeAll(async () => {
    process.env.VITEST = "true";
    process.env.MAIL_ALLOWED_DOMAINS = "example.com";
    __testSetGraphApi(graph.fn);
    for (const role of ["admin", "other"]) {
      const id = await ins(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, ?, 'Mail', ?, 'active')`, [em(role), role, role === "admin" ? "admin" : "agent"]);
      adminIds[role] = id;
      const t = crypto.randomBytes(32).toString("hex");
      await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 1 HOUR)`, [id, crypto.createHash("sha256").update(t).digest("hex")]);
      cookies[role] = `gw_admin_sid=${t}`;
    }
  });

  afterAll(async () => {
    __testSetGraphApi(null);
    if (prevDomains === undefined) delete process.env.MAIL_ALLOWED_DOMAINS;
    else process.env.MAIL_ALLOWED_DOMAINS = prevDomains;
    try {
      await cleanupPortalFixturesByPrefix(db, prefix);
    } finally {
      await db.end();
    }
  });

  const as = () => cookies.admin;
  const threadBySubject = async (subject: string) => one(`SELECT id, archived, filed FROM mail_threads WHERE mailbox_id = ? AND subject = ?`, [folderMailboxId, subject]);
  const sync = () => request(app).post(`/api/admin/mail/mailboxes/${folderMailboxId}/sync`).set("Cookie", as()).expect(200);
  let folderId = 0;

  const folderBox = em("folders");
  let folderMailboxId = 0;
  beforeAll(async () => {
    graph.addMailbox(folderBox);
    folderMailboxId = await ins(`INSERT INTO mailboxes (email, kind, created_by_admin_id) VALUES (?, 'shared', ?)`, [folderBox, adminIds.admin]);
  });

  it("creates a real Outlook folder and refuses duplicates and blanks", async () => {
    const r = await request(app).post("/api/admin/mail/folders").set("Cookie", as()).send({ mailbox_id: folderMailboxId, name: "Permits" }).expect(201);
    folderId = r.body.folders.find((f: { name: string }) => f.name === "Permits").id;
    expect(graph.customFolders(folderBox).map((f) => f.displayName)).toContain("Permits");
    expect((await request(app).post("/api/admin/mail/folders").set("Cookie", as()).send({ mailbox_id: folderMailboxId, name: "Permits" })).status).toBe(409);
    expect((await request(app).post("/api/admin/mail/folders").set("Cookie", as()).send({ mailbox_id: folderMailboxId, name: " " })).status).toBe(400);
  });

  it("files a thread, leaves Inbox, comes back; a filed folder can't be deleted", async () => {
    graph.receive(folderBox, { from: "city@example.com", subject: `${prefix}permit one` });
    await sync();
    const t = await threadBySubject(`${prefix}permit one`);
    await request(app).post(`/api/admin/mail/threads/${t.id}/move`).set("Cookie", as()).send({ folder_id: folderId }).expect(200);
    await sync();
    expect(await threadBySubject(`${prefix}permit one`)).toMatchObject({ filed: 1, archived: 0 });
    const inFolder = await request(app).get("/api/admin/mail/threads").query({ mailbox_id: folderMailboxId, mail_folder_id: folderId }).set("Cookie", as()).expect(200);
    expect(inFolder.body.threads.map((x: { id: number }) => x.id)).toContain(t.id);
    const inbox = await request(app).get("/api/admin/mail/threads").query({ mailbox_id: folderMailboxId, folder: "inbox" }).set("Cookie", as()).expect(200);
    expect(inbox.body.threads.map((x: { id: number }) => x.id)).not.toContain(t.id);
    expect((await request(app).delete(`/api/admin/mail/folders/${folderId}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as())).status).toBe(409);
    await request(app).post(`/api/admin/mail/threads/${t.id}/move`).set("Cookie", as()).send({ folder_id: null }).expect(200);
    await sync();
    expect(await threadBySubject(`${prefix}permit one`)).toMatchObject({ filed: 0, archived: 0 });
  });

  it("a folder already in Outlook shows up, and a person without send rights can't change anything", async () => {
    graph.customFolders(folderBox).push({ id: `folder-outlook-${stamp}`, displayName: "From Outlook", parentFolderId: "root", childFolderCount: 0, messages: [] });
    await db.execute(`UPDATE mailboxes SET mail_folders_synced_at = NULL WHERE id = ?`, [folderMailboxId]);
    await sync();
    const r = await request(app).get("/api/admin/mail/folders").query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
    expect(r.body.folders.map((f: { name: string }) => f.name)).toContain("From Outlook");
    expect((await request(app).post("/api/admin/mail/folders").set("Cookie", cookies.other).send({ mailbox_id: folderMailboxId, name: "Nope" })).status).toBe(403);
  });

  it("CRM rule files new matching mail; other mail stays", async () => {
    await request(app).post("/api/admin/mail/rules").set("Cookie", as()).send({ mailbox_id: folderMailboxId, engine: "crm", name: "Permits", subject: "permit two", folder_id: folderId, mark_read: true }).expect(201);
    graph.receive(folderBox, { from: "city@example.com", subject: `${prefix}permit two` });
    graph.receive(folderBox, { from: "city@example.com", subject: `${prefix}unrelated` });
    await sync();
    expect(await threadBySubject(`${prefix}permit two`)).toMatchObject({ filed: 1 });
    expect(await threadBySubject(`${prefix}unrelated`)).toMatchObject({ filed: 0 });
    expect((await request(app).post("/api/admin/mail/rules").set("Cookie", as()).send({ mailbox_id: folderMailboxId, engine: "crm", name: "Empty", folder_id: folderId })).status).toBe(400);
  });

  it("Outlook rule is created in Outlook; missing permission gets a clear answer, not a crash", async () => {
    await request(app).post("/api/admin/mail/rules").set("Cookie", as()).send({ mailbox_id: folderMailboxId, engine: "outlook", name: "City", from: "city@", folder_id: folderId }).expect(201);
    const rule = graph.rulesOf(folderBox)[0];
    expect(rule.conditions.senderContains).toEqual(["city@"]);
    const list = await request(app).get("/api/admin/mail/rules").query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
    expect(list.body.rules.find((r: { engine: string }) => r.engine === "outlook")).toMatchObject({ name: "City", folder_id: folderId, active: true });
    await request(app).delete(`/api/admin/mail/rules/outlook/${rule.id}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
    expect(graph.rulesOf(folderBox)).toEqual([]);
    graph.noRulesPermission = true;
    const denied = await request(app).get("/api/admin/mail/rules").query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
    expect(denied.body.outlook_error).toBe("errors.mailRulesPermission");
    expect((await request(app).post("/api/admin/mail/rules").set("Cookie", as()).send({ mailbox_id: folderMailboxId, engine: "outlook", name: "x", from: "a", folder_id: folderId })).body.error).toBe("errors.mailRulesPermission");
    graph.noRulesPermission = false;
  });

  // ── Nested folders (Inbox › Cities › Fontana), city contact rules, editing rules, alerts ──
  const govDomain = `gwmailf${stamp}.gov`;
  let citiesId = 0;
  let fontanaFolderId = 0;
  let cityId = 0;

  it("new folders go under Inbox, nest up to 3 levels, show their path; a parent with subfolders can't be deleted", async () => {
    const add = (name: string, parent_id?: number) => request(app).post("/api/admin/mail/folders").set("Cookie", as()).send({ mailbox_id: folderMailboxId, name, parent_id });
    const c = await add("Cities").expect(201);
    citiesId = c.body.folders.find((f: { name: string }) => f.name === "Cities").id;
    expect(graph.customFolders(folderBox).find((f) => f.displayName === "Cities")?.parentFolderId).toBe("inbox");
    const f = await add("Fontana", citiesId).expect(201);
    const fontana = f.body.folders.find((x: { name: string }) => x.name === "Fontana");
    fontanaFolderId = fontana.id;
    expect(fontana).toMatchObject({ parent_id: citiesId, path: ["Cities", "Fontana"], depth: 2 });
    const p = await add("Plans", fontanaFolderId).expect(201);
    const plans = p.body.folders.find((x: { name: string }) => x.name === "Plans");
    expect(plans).toMatchObject({ path: ["Cities", "Fontana", "Plans"], depth: 3 });
    expect((await add("Too deep", plans.id)).body.error).toBe("validation.mailFolderTooDeep");
    expect((await request(app).delete(`/api/admin/mail/folders/${citiesId}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as())).body.error).toBe("errors.mailFolderHasSubfolders");
    // Rediscovery from Outlook keeps the same tree (walks 3 levels down under Inbox).
    await db.execute(`UPDATE mailboxes SET mail_folders_synced_at = NULL WHERE id = ?`, [folderMailboxId]);
    await sync();
    const list = await request(app).get("/api/admin/mail/folders").query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
    expect(list.body.folders.map((x: { path: string[] }) => x.path.join("/"))).toEqual(expect.arrayContaining(["Cities", "Cities/Fontana", "Cities/Fontana/Plans"]));
    await request(app).delete(`/api/admin/mail/folders/${plans.id}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
  });

  it("CRM rule 'city contact of Fontana' files mail from its saved contacts and same .gov senders; rules can be edited", async () => {
    cityId = await ins(`INSERT INTO service_cities (name, active, pipeline_stage) VALUES (?, 0, 'target')`, [`${prefix}Fontana`]);
    const otherCity = await ins(`INSERT INTO service_cities (name, active, pipeline_stage) VALUES (?, 0, 'target')`, [`${prefix}Rialto`]);
    await ins(`INSERT INTO city_contacts (city_id, kind, name, email) VALUES (?, 'building', 'Building Desk', ?)`, [cityId, `${prefix}desk@${govDomain}`]);
    await ins(`INSERT INTO city_contacts (city_id, kind, name, email) VALUES (?, 'planning', 'Rialto Planning', ?)`, [otherCity, em("rialto")]);
    await request(app)
      .post("/api/admin/mail/rules")
      .set("Cookie", as())
      .send({ mailbox_id: folderMailboxId, engine: "crm", name: "Fontana city", person_kind: "city_contact", city_id: cityId, folder_id: fontanaFolderId })
      .expect(201);
    graph.receive(folderBox, { from: `${prefix}checker@${govDomain}`, subject: `${prefix}corrections 21` });
    graph.receive(folderBox, { from: em("rialto"), subject: `${prefix}rialto note` });
    await sync();
    expect(await threadBySubject(`${prefix}corrections 21`)).toMatchObject({ filed: 1 });
    expect(await threadBySubject(`${prefix}rialto note`)).toMatchObject({ filed: 0 });
    const rules = (await request(app).get("/api/admin/mail/rules").query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200)).body.rules;
    const crm = rules.find((r: { name: string }) => r.name === "Fontana city");
    expect(crm).toMatchObject({ person_kind: "city_contact", city_id: cityId, city_name: `${prefix}Fontana`, folder_id: fontanaFolderId });
    // Edit: any city now, renamed.
    await request(app)
      .put(`/api/admin/mail/rules/crm/${crm.id}`)
      .set("Cookie", as())
      .send({ mailbox_id: folderMailboxId, name: "Any city", person_kind: "city_contact", city_id: null, folder_id: fontanaFolderId })
      .expect(200);
    graph.receive(folderBox, { from: em("rialto"), subject: `${prefix}rialto two` });
    await sync();
    expect(await threadBySubject(`${prefix}rialto two`)).toMatchObject({ filed: 1 });
    expect((await request(app).put(`/api/admin/mail/rules/crm/${crm.id}`).set("Cookie", as()).send({ mailbox_id: folderMailboxId, name: "x", folder_id: fontanaFolderId })).body.error).toBe("validation.mailRule");
    expect((await request(app).put(`/api/admin/mail/rules/crm/${crm.id}`).set("Cookie", cookies.other).send({ mailbox_id: folderMailboxId, name: "x", subject: "y", folder_id: fontanaFolderId })).status).toBe(403);
    await request(app).delete(`/api/admin/mail/rules/crm/${crm.id}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
  });

  it("editing an Outlook rule replaces it, so a cleared condition really goes", async () => {
    await request(app).post("/api/admin/mail/rules").set("Cookie", as()).send({ mailbox_id: folderMailboxId, engine: "outlook", name: "City mail", from: "fontanaca", subject: "ADUPA", folder_id: fontanaFolderId }).expect(201);
    const before = graph.rulesOf(folderBox).find((r) => r.displayName === "City mail")!;
    await request(app)
      .put(`/api/admin/mail/rules/outlook/${before.id}`)
      .set("Cookie", as())
      .send({ mailbox_id: folderMailboxId, name: "City mail", subject: "ADUPA", folder_id: fontanaFolderId, mark_read: true })
      .expect(200);
    const after = graph.rulesOf(folderBox).filter((r) => r.displayName === "City mail");
    expect(after).toHaveLength(1);
    expect(after[0].id).not.toBe(before.id);
    expect(after[0]).toMatchObject({ sequence: before.sequence, isEnabled: true, conditions: { subjectContains: ["ADUPA"] }, actions: { markAsRead: true } });
    expect(after[0].conditions.senderContains).toBeUndefined();
    await request(app).delete(`/api/admin/mail/rules/outlook/${after[0].id}`).query({ mailbox_id: folderMailboxId }).set("Cookie", as()).expect(200);
  });

  it("alerts: mail an Outlook rule files on arrival still alerts; 'every email' mailboxes alert for anyone", async () => {
    await db.execute(`UPDATE mailboxes SET created_at = NOW() - INTERVAL 1 DAY WHERE id = ?`, [folderMailboxId]);
    await db.execute(`INSERT IGNORE INTO mailbox_access (mailbox_id, admin_id, can_send) VALUES (?, ?, 1)`, [folderMailboxId, adminIds.admin]);
    const bells = async () => Number((await one(`SELECT COUNT(*) n FROM admin_notifications WHERE admin_id = ? AND event_key = 'inbound_email'`, [adminIds.admin])).n);
    const start = await bells();
    // Filed into Cities › Fontana before the CRM ever saw it in Inbox (an Outlook rule).
    const filed = graph.receive(folderBox, { from: `${prefix}desk@${govDomain}`, subject: `${prefix}filed on arrival` });
    const fontanaGraph = graph.customFolders(folderBox).find((f) => f.displayName === "Fontana")!.id;
    graph.moveMessage(folderBox, filed.id, fontanaGraph);
    await sync();
    expect(await bells()).toBe(start + 1);
    expect((await one(`SELECT alerted_at FROM mail_messages WHERE subject = ?`, [`${prefix}filed on arrival`])).alerted_at).not.toBeNull();
    // Unknown sender: nothing until the mailbox alerts on every email.
    graph.receive(folderBox, { from: em("news"), subject: `${prefix}newsletter one` });
    await sync();
    expect(await bells()).toBe(start + 1);
    const on = await request(app).patch(`/api/admin/mail/mailboxes/${folderMailboxId}`).set("Cookie", as()).send({ alert_all_mail: true }).expect(200);
    expect(on.body.mailboxes.find((m: { id: number }) => m.id === folderMailboxId).alert_all_mail).toBe(true);
    graph.receive(folderBox, { from: em("news"), subject: `${prefix}newsletter two` });
    await sync();
    expect(await bells()).toBe(start + 2);
    expect((await request(app).patch(`/api/admin/mail/mailboxes/${folderMailboxId}`).set("Cookie", cookies.other).send({ alert_all_mail: false })).status).toBe(403);
    await request(app).patch(`/api/admin/mail/mailboxes/${folderMailboxId}`).set("Cookie", as()).send({ alert_all_mail: false }).expect(200);
    graph.receive(folderBox, { from: em("news"), subject: `${prefix}newsletter three` });
    await sync();
    expect(await bells()).toBe(start + 2);
  });
});
