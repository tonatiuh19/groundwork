import { describe, expect, it } from "vitest";
import { cityPipelineRoleAllowed } from "./index";

/** City Pipeline-only staff: the only admin routes they can reach (pure). */
describe("cityPipelineRoleAllowed", () => {
  it("allows the pipeline, its own session and profile / bell", () => {
    for (const u of ["/api/admin/city-pipeline", "/api/admin/city-pipeline/12", "/api/admin/city-pipeline/12/documents?x=1", "/api/admin/auth/me", "/api/admin/me", "/api/admin/me/notifications", "/api/admin/me/notifications/read"])
      expect(cityPipelineRoleAllowed(u)).toBe(true);
  });
  it("blocks everything else, including look-alikes", () => {
    for (const u of ["/api/admin/clients", "/api/admin/conversations/inbox", "/api/admin/city-partners", "/api/admin/city-pipelinex", "/api/admin/me/mcp-connections", "/api/admin/settings", "/api/admin/mail/status"])
      expect(cityPipelineRoleAllowed(u)).toBe(false);
  });
});
