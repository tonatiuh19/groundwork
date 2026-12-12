/**
 * Projects board audit (Playwright): drives /admin/projects at desktop, tablet and phone sizes with
 * real scroll gestures (wheel, diagonal trackpad, touch) and fails on any layout or reachability gap:
 * page scrolling sideways, clipped cards / controls, a column whose last card or "Load more" can't be
 * reached, Load more not loading, the last column unreachable sideways, phone stage tabs broken,
 * the loading skeleton blank, keyboard open, drag-and-drop rollback, Spanish overflow, list view.
 *
 *   (dev server running, NOTIFY_SANDBOX=true)   npx tsx scripts/board-audit.mts [outDir]
 *
 * Board data is mocked through page.route (no fake projects in the DB); every non-GET request is
 * intercepted, so nothing is written. Signs in with an @example.com fixture admin (prefix gwqa-<ts>-),
 * cleaned up at the end. Never signs in as real staff.
 */
import "dotenv/config";
import crypto from "crypto";
import { mkdirSync } from "fs";
import { chromium, type BrowserContext, type Page } from "playwright";
import { cleanupPortalFixturesByPrefix, createIntegrationTestPool } from "../api/testDbCleanup.ts";

const BASE = process.env.E2E_BASE || "https://localhost:8080";
const OUT = process.argv[2] || "board-audit";
mkdirSync(OUT, { recursive: true });

const MILESTONES = ["lead", "financing", "contracted", "in_build", "closed", "cancelled"] as const;
type M = (typeof MILESTONES)[number];
const PAGE = 25;
const TOTALS: Record<M, number> = { lead: 60, financing: 7, contracted: 3, in_build: 26, closed: 1, cancelled: 0 };

const longText = (i: number) =>
  i % 5 === 0 ? "Maximiliano Bartholomew Rodríguez-Villanueva de la Fuente" : i % 7 === 0 ? "Wu" : `Client ${i} Example`;
const project = (m: M, i: number) => ({
  id: 900000 + i,
  public_id: `GW-${m.slice(0, 2).toUpperCase()}${String(i).padStart(6, "0")}`,
  client_id: 1,
  lead_id: null,
  affiliate_id: i % 2 ? 1 : null,
  contractor_id: i % 3 === 0 ? 1 : null,
  assigned_admin_id: null,
  adu_plan_id: null,
  milestone: m,
  milestone_changed_at: "2026-11-17T10:00:00Z",
  property_address: i % 4 === 0 ? "31000 Extraordinarily Long Boulevard Northeast Apartment 1234B" : "1419 Quail Ct",
  property_city: i % 4 === 0 ? null : "San Bernardino",
  property_state: "CA",
  property_zip: "92404",
  sq_ft: 800,
  loan_lender_type: "none",
  loan_lender_name: null,
  loan_status: "not_started",
  loan_finalized_at: null,
  anchor_external_id: null,
  anchor_last_synced_at: null,
  commission_expected_pay_at: null,
  commission_paid_at: null,
  notes: null,
  created_at: "2026-11-01T10:00:00Z",
  client_name: longText(i),
  client_email: `c${i}@example.com`,
  affiliate_name: i % 2 ? "Remedio Strategies Limited Liability Company Holdings" : null,
  contractor_name: i % 3 === 0 ? "Erik Lutz Construction" : null,
  plan_name: i % 6 === 0 ? "The Summit Deluxe Two-Story Plan" : null,
  deal_status_en: i % 4 === 1 ? "Not enough equity in the property yet" : null,
  deal_status_es: i % 4 === 1 ? "Todavía no hay suficiente capital en la propiedad" : null,
  deal_status_tone: i % 4 === 1 ? "bad" : null,
});
const column = (m: M, offset: number) => {
  const total = TOTALS[m];
  const items = Array.from({ length: Math.max(0, Math.min(PAGE, total - offset)) }, (_, k) => project(m, offset + k + 1));
  return { items, total, offset, limit: PAGE, has_more: offset + items.length < total };
};

type Opts = { delayBoard?: number; failPatch?: boolean };
async function mockApi(page: Page, opts: Opts = {}) {
  await page.route(/\/api\/admin\/projects\/board(\?|$)/, async (route) => {
    const u = new URL(route.request().url());
    const m = u.searchParams.get("milestone") as M | null;
    if (opts.delayBoard && !m) await new Promise((r) => setTimeout(r, opts.delayBoard));
    const body = m
      ? { ok: true, milestone: m, q: "", ...column(m, Number(u.searchParams.get("offset") || 0)) }
      : {
          ok: true,
          q: "",
          limit: PAGE,
          filters: { affiliate_id: null, contractor_id: null, assigned_admin_id: null, loan_status: null },
          columns: Object.fromEntries(MILESTONES.map((x) => [x, column(x, 0)])),
        };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
  // Never write anything: every mutation is answered here.
  await page.route("**/api/**", async (route) => {
    const method = route.request().method();
    if (method === "GET" || method === "HEAD") return route.fallback();
    if (/\/api\/admin\/projects\//.test(route.request().url()) && method === "PATCH") {
      return route.fulfill({ status: opts.failPatch ? 500 : 409, contentType: "application/json", body: JSON.stringify({ error: "errors.generic" }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
}

const issues: string[] = [];
const fail = (where: string, msg: string) => {
  issues.push(`${where}: ${msg}`);
  console.log(`  ✗ ${msg}`);
};
const pass = (msg: string) => console.log(`  ✓ ${msg}`);

/** Real scroll gesture through Chrome's input pipeline (wheel / trackpad / touch). */
async function gesture(page: Page, x: number, y: number, dx: number, dy: number, source: "mouse" | "touch") {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.synthesizeScrollGesture", {
    x: Math.round(x),
    y: Math.round(y),
    xDistance: -dx,
    yDistance: -dy,
    gestureSourceType: source,
    speed: 4000,
    repeatCount: 0,
  });
  await cdp.detach();
  await page.waitForTimeout(250);
}

/** Generic layout scan: page sideways scroll + clipped elements outside an intentional scroller. */
const layoutScan = () => {
  const vw = document.documentElement.clientWidth;
  const out: string[] = [];
  const pageOverflow = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
  if (pageOverflow > 0) out.push(`page scrolls sideways +${pageOverflow}px`);
  const name = (h: Element) => `${h.tagName.toLowerCase()}.${String((h as HTMLElement).className).split(" ")[0]}`;
  document.querySelectorAll(".portal-page *").forEach((el) => {
    const h = el as HTMLElement;
    const r = h.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // Inside the desktop board the sideways scroll is intentional.
    if (h.closest(".pf-board") && getComputedStyle(h.closest(".pf-board")!).overflowX === "auto") return;
    if (r.right > vw + 1 && getComputedStyle(h).position !== "fixed") out.push(`off-screen ${name(h)} (+${Math.round(r.right - vw)}px)`);
  });
  // Content wider than its card (text not wrapping).
  document.querySelectorAll(".pf-board-card, .pf-board-card *").forEach((el) => {
    const h = el as HTMLElement;
    if (h.scrollWidth > h.clientWidth + 1 && getComputedStyle(h).overflowX !== "visible" && getComputedStyle(h).textOverflow !== "ellipsis")
      out.push(`clipped text in ${name(h)}`);
    const card = h.closest(".pf-board-card");
    if (card && h !== card) {
      const cr = card.getBoundingClientRect(), r = h.getBoundingClientRect();
      if (r.width && r.right > cr.right + 1) out.push(`${name(h)} sticks out of its card (+${Math.round(r.right - cr.right)}px)`);
    }
  });
  document.querySelectorAll(".pf-header button, .pf-header a, .pf-filters > *, .pf-board-tab").forEach((el) => {
    const h = el as HTMLElement, r = h.getBoundingClientRect();
    if (r.width && (r.left < -1 || r.right > vw + 1)) out.push(`control off-screen ${name(h)}`);
    if (h.scrollWidth > h.clientWidth + 2 && getComputedStyle(h).textOverflow !== "ellipsis" && h.tagName !== "SELECT") out.push(`control text clipped ${name(h)}`);
  });
  return [...new Set(out)].slice(0, 8);
};

async function openBoard(ctx: BrowserContext, opts: Opts = {}, lang = "en") {
  const page = await ctx.newPage();
  await page.addInitScript("window.__name = (f) => f");
  await page.addInitScript(`try { localStorage.setItem("gw_admin_projects_view_v2", "board"); localStorage.setItem("i18nextLng", ${JSON.stringify(lang)}); } catch {}`);
  await mockApi(page, opts);
  await page.goto(`${BASE}/admin/projects`, { waitUntil: "domcontentloaded" });
  if (!opts.delayBoard) await page.waitForSelector(".pf-board-card", { timeout: 30000 });
  return page;
}

/** Desktop: every column's last card + Load more reachable, Load more works, last column reachable. */
async function desktopChecks(page: Page, where: string, source: "mouse" | "touch") {
  const vh = page.viewportSize()!.height;
  const board = await page.evaluate(() => {
    const b = document.querySelector(".pf-board")!.getBoundingClientRect();
    const main = document.querySelector(".portal-main") as HTMLElement;
    return { bottom: b.bottom, h: b.height, mainScroll: main.scrollHeight - main.clientHeight };
  });
  if (board.bottom > vh + 1 && board.mainScroll <= 0) fail(where, `board bottom ${Math.round(board.bottom)} below window ${vh} and page can't scroll`);
  else pass(`board bottom on screen or page scrolls (${Math.round(board.bottom)}/${vh})`);

  for (const [m, diagonal] of [["lead", false], ["in_build", true]] as const) {
    const col = page.locator(`.pf-board-col--${m}`);
    await col.scrollIntoViewIfNeeded();
    const box = (await col.boundingBox())!;
    const x = Math.max(5, Math.min(box.x + box.width / 2, page.viewportSize()!.width - 5));
    const y = Math.min(box.y + Math.min(box.height / 2, 300), vh - 30);
    // Diagonal = trackpad swipe that isn't perfectly vertical (the latching case).
    await gesture(page, x, y, diagonal ? 60 : 0, 6000, source);
    await gesture(page, x, y, 0, 6000, source);
    const r = await page.evaluate((mm) => {
      const c = document.querySelector(`.pf-board-col--${mm}`)!;
      const body = c.querySelector(".pf-board-col-body") as HTMLElement;
      const more = c.querySelector(".pf-board-more") as HTMLElement | null;
      const last = (more || body.lastElementChild) as HTMLElement;
      const lr = last.getBoundingClientRect(), br = body.getBoundingClientRect();
      return { hasMore: !!more, lastBottom: lr.bottom, bodyBottom: br.bottom, vh: innerHeight, bodyScroll: body.scrollTop, bodyMax: body.scrollHeight - body.clientHeight };
    }, m);
    const visible = r.lastBottom <= Math.min(r.bodyBottom, r.vh) + 1;
    if (!visible) fail(where, `${m}${diagonal ? " (diagonal swipe)" : ""}: last item not reachable (bottom ${Math.round(r.lastBottom)}, column ${Math.round(r.bodyBottom)}, window ${r.vh}; scrolled ${r.bodyScroll}/${r.bodyMax})`);
    else pass(`${m}${diagonal ? " (diagonal swipe)" : ""}: scrolled to the end, ${r.hasMore ? "Load more" : "last card"} visible`);

    if (r.hasMore && visible) {
      const before = await col.locator(".pf-board-card").count();
      await col.locator(".pf-board-more").click();
      await page.waitForFunction(([mm, n]) => document.querySelectorAll(`.pf-board-col--${mm} .pf-board-card`).length > (n as number), [m, before] as const, { timeout: 8000 }).catch(() => {});
      const after = await col.locator(".pf-board-card").count();
      if (after <= before) fail(where, `${m}: Load more didn't add cards (${before} → ${after})`);
      else pass(`${m}: Load more ${before} → ${after}`);
    }
  }

  // Sideways: last column fully reachable.
  const bb = (await page.locator(".pf-board").boundingBox())!;
  await gesture(page, bb.x + bb.width / 2, Math.min(bb.y + 60, vh - 30), 4000, 0, source);
  const side = await page.evaluate(() => {
    const b = document.querySelector(".pf-board") as HTMLElement;
    const last = document.querySelector(".pf-board-col--cancelled")!.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    return { needed: b.scrollWidth > b.clientWidth, at: b.scrollLeft, max: b.scrollWidth - b.clientWidth, lastRight: last.right, boardRight: br.right, vw: document.documentElement.clientWidth };
  });
  if (side.lastRight > Math.min(side.boardRight, side.vw) + 2) fail(where, `last column not reachable sideways (scrolled ${side.at}/${side.max})`);
  else pass(side.needed ? `sideways scroll reaches Cancelled (${side.at}/${side.max})` : "all columns fit, no sideways scroll needed");
}

/** Phones / tablets portrait: stage tabs, one column, page scroll to Load more. */
async function phoneChecks(page: Page, where: string) {
  const tabs = page.locator(".pf-board-tab");
  if ((await tabs.count()) !== 6 || !(await tabs.first().isVisible())) return fail(where, "stage tabs missing");
  pass("6 stage tabs visible");
  for (let i = 0; i < 6; i++) {
    await tabs.nth(i).click();
    const shown = await page.evaluate(() => [...document.querySelectorAll(".pf-board-col")].filter((c) => (c as HTMLElement).offsetParent).length);
    if (shown !== 1) fail(where, `tab ${MILESTONES[i]}: ${shown} columns shown`);
  }
  pass("each tab shows exactly one column");
  await tabs.nth(0).click();
  const vp = page.viewportSize()!;
  await gesture(page, vp.width / 2, vp.height / 2, 0, 20000, "touch");
  const r = await page.evaluate(() => {
    const more = document.querySelector(".pf-board-col--lead .pf-board-more") as HTMLElement | null;
    const bar = document.querySelector(".portal-tabbar") as HTMLElement | null;
    const barTop = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : innerHeight;
    const rr = more?.getBoundingClientRect();
    return { has: !!more, bottom: rr?.bottom ?? 0, top: rr?.top ?? 0, limit: barTop };
  });
  if (!r.has) fail(where, "Lead Load more missing");
  else if (r.bottom > r.limit + 1 || r.top < 0) fail(where, `Load more not reachable by touch scroll (bottom ${Math.round(r.bottom)}, visible area ${Math.round(r.limit)})`);
  else {
    pass("touch scroll reaches Load more above the bottom tab bar");
    const before = await page.locator(".pf-board-col--lead .pf-board-card").count();
    await page.locator(".pf-board-col--lead .pf-board-more").click();
    await page.waitForTimeout(1200);
    const after = await page.locator(".pf-board-col--lead .pf-board-card").count();
    if (after <= before) fail(where, `Load more didn't add cards (${before} → ${after})`);
    else pass(`Load more ${before} → ${after}`);
  }
  // Empty stage message.
  await tabs.nth(5).click();
  if (!(await page.locator(".pf-board-col--cancelled .pf-board-empty").isVisible())) fail(where, "empty stage message not visible");
  else pass("empty stage shows its message");
}

const db = createIntegrationTestPool();
const prefix = `gwqa-${Date.now()}-`;
const sha = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
try {
  const [ins]: any = await db.execute(`INSERT INTO admins (email, first_name, last_name, role, status) VALUES (?, 'Board', 'Audit', 'super_admin', 'active')`, [`${prefix}admin@example.com`]);
  const token = crypto.randomBytes(32).toString("hex");
  await db.execute(`INSERT INTO admin_sessions (admin_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 2 HOUR)`, [ins.insertId, sha(token)]);
  const cookie = { name: "gw_admin_sid", value: token, domain: new URL(BASE).hostname, path: "/", secure: true, httpOnly: true, sameSite: "Lax" as const };

  const browser = await chromium.launch();
  const sizes = [
    { w: 2308, h: 1311, label: "wide monitor" },
    { w: 1920, h: 1080, label: "desktop" },
    { w: 1440, h: 900, label: "laptop" },
    { w: 1280, h: 600, label: "short laptop" },
    { w: 1154, h: 655, label: "small laptop" },
    { w: 1024, h: 768, label: "tablet landscape", touch: true },
    { w: 901, h: 700, label: "desktop breakpoint" },
    { w: 900, h: 700, label: "phone breakpoint", touch: true },
    { w: 768, h: 1024, label: "tablet portrait", touch: true },
    { w: 430, h: 932, label: "large phone", touch: true },
    { w: 375, h: 667, label: "phone", touch: true },
    { w: 320, h: 568, label: "small phone", touch: true },
  ];
  for (const s of sizes) {
    const where = `${s.w}x${s.h}`;
    console.log(`\n${where} (${s.label})`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: s.w, height: s.h }, isMobile: !!s.touch && s.w <= 900, hasTouch: !!s.touch });
    await ctx.addCookies([cookie]);
    const page = await openBoard(ctx);
    const scan = await page.evaluate(layoutScan);
    scan.length ? scan.forEach((x) => fail(where, x)) : pass("no sideways page scroll, nothing clipped");
    await page.screenshot({ path: `${OUT}/board-${s.w}x${s.h}.png` });
    if (s.w > 900) await desktopChecks(page, where, s.touch ? "touch" : "mouse");
    else await phoneChecks(page, where);
    await page.screenshot({ path: `${OUT}/board-${s.w}x${s.h}-after.png` });
    await ctx.close();
  }

  // Loading skeleton (slow API): must show something at every layout.
  for (const w of [1440, 375]) {
    const where = `skeleton ${w}`;
    console.log(`\n${where}`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: w, height: 800 }, hasTouch: w < 900, isMobile: w < 900 });
    await ctx.addCookies([cookie]);
    const page = await openBoard(ctx, { delayBoard: 6000 });
    await page.waitForSelector(".pf-board--skeleton", { timeout: 15000 }).catch(() => {});
    const vis = await page.evaluate(() => [...document.querySelectorAll(".pf-board--skeleton .pf-board-skel-card")].filter((e) => (e as HTMLElement).offsetParent).length);
    if (!vis) fail(where, "loading skeleton is blank (no placeholder cards visible)");
    else pass(`skeleton shows ${vis} placeholder cards`);
    await page.screenshot({ path: `${OUT}/skeleton-${w}.png` });
    await ctx.close();
  }

  // Spanish (longer labels).
  for (const w of [1440, 375, 320]) {
    const where = `es ${w}`;
    console.log(`\n${where}`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: w, height: 800 }, hasTouch: w < 900, isMobile: w < 900 });
    await ctx.addCookies([cookie]);
    const page = await openBoard(ctx, {}, "es");
    const scan = await page.evaluate(layoutScan);
    scan.length ? scan.forEach((x) => fail(where, x)) : pass("Spanish: nothing clipped or off-screen");
    await page.screenshot({ path: `${OUT}/es-${w}.png` });
    await ctx.close();
  }

  // Keyboard + drag-and-drop (desktop).
  {
    const where = "interaction 1440";
    console.log(`\n${where}`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    await ctx.addCookies([cookie]);
    const page = await openBoard(ctx, { failPatch: true });
    const first = page.locator(".pf-board-col--lead .pf-board-card").first();
    const id = (await first.locator("strong").textContent())!.trim();
    await first.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(`**/admin/projects/${id}`, { timeout: 5000 }).then(() => pass("Enter on a focused card opens the project"), () => fail(where, "Enter on a focused card didn't open it"));
    await page.goBack();
    await page.waitForSelector(".pf-board-card");
    // Lead → Financing is a normal forward move (no confirm). PATCH fails → card must roll back.
    const card = page.locator(".pf-board-col--lead .pf-board-card").first();
    await card.dragTo(page.locator(".pf-board-col--financing .pf-board-col-body"));
    await page.waitForTimeout(1500);
    const backInLead = await page.locator(`.pf-board-col--lead .pf-board-card:has(strong:text-is("${id}"))`).count();
    const err = await page.locator(".pf-board-wrap .form-error, .pf-board-wrap [role=alert]").count();
    if (!backInLead) fail(where, "failed move didn't roll the card back to Lead");
    else pass("failed move rolls the card back");
    if (!err) fail(where, "failed move shows no error");
    else pass("failed move shows an error");
    // Lead → Cancelled asks to confirm; the modal must fit the window.
    await page.locator(".pf-board").evaluate((b) => (b.scrollLeft = b.scrollWidth));
    await page.locator(".pf-board-col--lead .pf-board-card").nth(1).dragTo(page.locator(".pf-board-col--cancelled .pf-board-col-body"));
    const modal = page.locator("[role=dialog]");
    if (!(await modal.isVisible().catch(() => false))) fail(where, "dropping on Cancelled didn't ask to confirm");
    else pass("dropping on Cancelled asks to confirm");
    await ctx.close();
  }

  // Touch devices: cards are drag-only on desktop, so touch needs the "Move to" picker.
  {
    const where = "touch stage change";
    console.log(`\n${where}`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
    await ctx.addCookies([cookie]);
    const page = await openBoard(ctx, { failPatch: true });
    const card = page.locator(".pf-board-col--lead .pf-board-card").first();
    const id = (await card.locator("strong").textContent())!.trim();
    const pick = card.locator("select.pf-board-move");
    if (!(await pick.isVisible().catch(() => false))) fail(where, "no way to move a project between stages on touch");
    else {
      pass("cards have a Move to picker on touch");
      await pick.selectOption("cancelled");
      const modal = page.locator("[role=dialog]");
      if (!(await modal.isVisible().catch(() => false))) fail(where, "picking Cancelled didn't ask to confirm");
      else {
        const box = (await modal.boundingBox())!;
        if (box.x < 0 || box.x + box.width > 375 + 1) fail(where, `confirm modal doesn't fit the phone (${Math.round(box.x)}..${Math.round(box.x + box.width)})`);
        else pass("picking Cancelled asks to confirm, modal fits the phone");
        await page.keyboard.press("Escape");
        await page.locator("[role=dialog] button").last().click({ timeout: 1500 }).catch(() => {});
      }
      if (page.url().includes(`/admin/projects/${id}`)) fail(where, "using the picker opened the project");
      else pass("using the picker doesn't open the project");
      await page.waitForTimeout(400);
      await page.locator(".pf-board-col--lead .pf-board-card").first().locator("select.pf-board-move").selectOption("financing");
      await page.waitForTimeout(1500);
      const back = await page.locator(`.pf-board-col--lead .pf-board-card:has(strong:text-is("${id}"))`).count();
      back ? pass("failed picker move rolls back to Lead") : fail(where, "failed picker move didn't roll back");
    }
    await ctx.close();
    const desk = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1440, height: 900 } });
    await desk.addCookies([cookie]);
    const dp = await openBoard(desk);
    (await dp.locator("select.pf-board-move").first().isVisible()) ? fail("desktop mouse", "Move to picker shows on a mouse desktop (should drag)") : pass("desktop mouse: picker hidden, drag used");
    await desk.close();
  }

  // List view at phone + desktop.
  for (const w of [1440, 375, 320]) {
    const where = `list ${w}`;
    console.log(`\n${where}`);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: w, height: 800 }, hasTouch: w < 900, isMobile: w < 900 });
    await ctx.addCookies([cookie]);
    const page = await ctx.newPage();
    await page.addInitScript("window.__name = (f) => f");
    await page.addInitScript(`try { localStorage.setItem("gw_admin_projects_view_v2", "list"); } catch {}`);
    await mockApi(page);
    await page.goto(`${BASE}/admin/projects`, { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const scan = await page.evaluate(layoutScan);
    scan.length ? scan.forEach((x) => fail(where, x)) : pass("list view: nothing clipped or off-screen");
    await page.screenshot({ path: `${OUT}/list-${w}.png`, fullPage: true });
    await ctx.close();
  }
  await browser.close();
} finally {
  await cleanupPortalFixturesByPrefix(db, prefix);
  await db.end();
}
console.log(issues.length ? `\n${issues.length} issue(s):\n- ${issues.join("\n- ")}` : "\nProjects board: no issues");
process.exitCode = issues.length ? 1 : 0;
