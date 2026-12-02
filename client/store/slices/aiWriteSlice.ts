import { createSlice } from "@reduxjs/toolkit";
import type { AiImproveKind } from "@shared/api";
import { api } from "@/lib/api";
import { createApiThunk } from "@/lib/portalThunk";

/** Improve with AI: the server rewrites a staff draft (never sends it, never invents facts). */
export const improveDraft = createApiThunk("aiWrite/improve", "admin", async (a: { text: string; kind: AiImproveKind }) =>
  (await api.post<{ text: string }>("/admin/ai/improve-text", a)).data.text,
);

/** Settings → AI: is the Anthropic key working? (`force` = check now instead of the 1-hour cache). */
export type AiKeyStatus = "ok" | "invalid" | "missing" | "error";
export const fetchAiHealth = createApiThunk("aiWrite/health", "admin", async (force: boolean) =>
  (await api.get<{ status: AiKeyStatus; checked_at: string }>("/admin/ai/health", { params: force ? { force: "1" } : undefined })).data,
);

/** Errors that mean "AI is off for everyone" (stop calling this session). */
const OFF_ERRORS = ["errors.aiUnavailable", "errors.aiKeyInvalid", "errors.aiKeyMissing"];

const UNAVAILABLE_KEY = "gw_ai_unavailable";
const readUnavailable = (): string | null => {
  try {
    return window.sessionStorage.getItem(UNAVAILABLE_KEY);
  } catch {
    return null;
  }
};

/**
 * `unavailable`: the AI isn't set up (no / invalid key). Every composer then shows "Coming soon" instead
 * of calling again; remembered for this browser session (a new session tries once more).
 */
type State = { busy: number; unavailable: boolean; offReason: string | null; health: { status: AiKeyStatus; checked_at: string } | null; healthLoading: boolean };
const aiWriteSlice = createSlice({
  name: "aiWrite",
  initialState: (): State => {
    const stored = typeof window !== "undefined" ? readUnavailable() : null;
    return { busy: 0, unavailable: Boolean(stored), offReason: stored && stored !== "1" ? stored : null, health: null, healthLoading: false };
  },
  reducers: {},
  extraReducers: (b) =>
    b
      .addCase(improveDraft.pending, (s) => {
        s.busy += 1;
      })
      .addCase(improveDraft.fulfilled, (s) => {
        s.busy = Math.max(0, s.busy - 1);
        s.unavailable = false;
      })
      .addCase(improveDraft.rejected, (s, a) => {
        s.busy = Math.max(0, s.busy - 1);
        if (a.payload && OFF_ERRORS.includes(a.payload)) {
          s.unavailable = true;
          s.offReason = a.payload;
          try {
            window.sessionStorage.setItem(UNAVAILABLE_KEY, a.payload);
          } catch {
            /* storage unavailable */
          }
        }
      })
      .addCase(fetchAiHealth.pending, (s) => {
        s.healthLoading = true;
      })
      .addCase(fetchAiHealth.fulfilled, (s, a) => {
        s.healthLoading = false;
        s.health = a.payload;
        // A working key clears this session's "off" state so the buttons come back.
        if (a.payload.status === "ok" && s.unavailable) {
          s.unavailable = false;
          s.offReason = null;
          try {
            window.sessionStorage.removeItem(UNAVAILABLE_KEY);
          } catch {
            /* storage unavailable */
          }
        }
      })
      .addCase(fetchAiHealth.rejected, (s) => {
        s.healthLoading = false;
      }),
});
export default aiWriteSlice.reducer;
