import { describe, expect, it } from "vitest";
import { cityPipelineRoleAllowed } from "./index";

/** City Pipeline-only staff: the only admin routes they can reach (pure). */
describe("cityPipelineRoleAllowed", () => {
  it("allows the pipeline, its own session, profile / bell and alert settings", () => {
    for (const u of ["/api/admin/city-pipeline", "/api/admin/city-pipeline/12", "/api/admin/city-pipeline/12/documents?x=1", "/api/admin/city-pipeline/12/emails", "/api/admin/auth/me", "/api/admin/me", "/api/admin/me/notifications", "/api/admin/me/notifications/read", "/api/admin/me/notification-prefs"])
      expect(cityPipelineRoleAllowed(u)).toBe(true);
    expect(cityPipelineRoleAllowed("/api/admin/me/notification-prefs", "PUT")).toBe(true);
  });
  it("allows the scoped Mail routes: read, mark read, reply, attach, reply drafts, Improve with AI", () => {
    const ok: Array<[string, string]> = [
      ["GET", "/api/admin/mail/status"],
      ["GET", "/api/admin/mail/threads?folder=all"],
      ["GET", "/api/admin/mail/threads/9"],
      ["PATCH", "/api/admin/mail/threads/9"],
      ["GET", "/api/admin/mail/folders?mailbox_id=3"],
      ["GET", "/api/admin/mail/messages/4/attachments"],
      ["GET", "/api/admin/mail/messages/4/attachments/AAMk-1"],
      ["GET", "/api/admin/mail/messages/4/inline/img1"],
      ["POST", "/api/admin/mail/send"],
      ["POST", "/api/admin/mail/sync-visible"],
      ["POST", "/api/admin/mail/signature"],
      ["POST", "/api/admin/mail/attachments/upload-token"],
      ["GET", "/api/admin/mail/drafts"],
      ["PUT", "/api/admin/mail/drafts"],
      ["DELETE", "/api/admin/mail/drafts/5"],
      ["POST", "/api/admin/ai/improve-text"],
      ["GET", "/api/admin/me/signature"],
      ["PUT", "/api/admin/me/signature"],
      ["POST", "/api/admin/signatures/preview"],
    ];
    for (const [m, u] of ok) expect(cityPipelineRoleAllowed(u, m), `${m} ${u}`).toBe(true);
  });
  it("blocks everything else, including look-alikes and Mail writes beyond replying", () => {
    for (const u of ["/api/admin/clients", "/api/admin/conversations/inbox", "/api/admin/city-partners", "/api/admin/city-pipelinex", "/api/admin/me/mcp-connections", "/api/admin/settings", "/api/admin/mail/mailboxes", "/api/admin/mail/rules", "/api/admin/mail/last-email", "/api/admin/mail/oauth/start"])
      expect(cityPipelineRoleAllowed(u), u).toBe(false);
    const no: Array<[string, string]> = [
      ["POST", "/api/admin/mail/folders"],
      ["PATCH", "/api/admin/mail/folders/3"],
      ["DELETE", "/api/admin/mail/threads/9"],
      ["POST", "/api/admin/mail/threads/9/move"],
      ["POST", "/api/admin/mail/rules"],
      ["POST", "/api/admin/mail/mailboxes/3/sync"],
      ["PATCH", "/api/admin/mail/mailboxes/3"],
      ["DELETE", "/api/admin/mail/messages/4/attachments"],
      ["GET", "/api/admin/settings/email-signature"],
      ["PUT", "/api/admin/mailboxes/3/signature"],
    ];
    for (const [m, u] of no) expect(cityPipelineRoleAllowed(u, m), `${m} ${u}`).toBe(false);
  });
});
