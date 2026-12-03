import { createSlice } from "@reduxjs/toolkit";
import type { ComposerSignature, EmailSignature, EmailSignatureCompany, EmailSignatureDesign } from "@shared/api";
import { api } from "@/lib/api";
import { createApiThunk } from "@/lib/portalThunk";

/** Email signatures: my own, shared mailboxes, company settings, live previews and the composer's choice. */
export type SigOwner = { owner: "me" } | { owner: "mailbox"; mailboxId: number };

export const fetchSignature = createApiThunk<{ signature: EmailSignature | null; company_default?: EmailSignatureDesign | null }, SigOwner>(
  "signature/fetch",
  "admin",
  async (o) => (await api.get(o.owner === "me" ? "/admin/me/signature" : `/admin/mailboxes/${o.mailboxId}/signature`)).data,
);
export const saveSignature = createApiThunk<{ signature: EmailSignature }, SigOwner & { body: EmailSignature }>(
  "signature/save",
  "admin",
  async ({ body, ...o }) => (await api.put(o.owner === "me" ? "/admin/me/signature" : `/admin/mailboxes/${(o as { mailboxId: number }).mailboxId}/signature`, body)).data,
);
export const previewSignature = createApiThunk<{ full: string; short: string }, SigOwner & { draft: Omit<EmailSignature, "default_new" | "default_reply">; lang: "en" | "es"; company?: EmailSignatureCompany }>(
  "signature/preview",
  "admin",
  async ({ draft, lang, company, ...o }) =>
    (await api.post("/admin/signatures/preview", { owner: o.owner, mailbox_id: o.owner === "mailbox" ? (o as { mailboxId: number }).mailboxId : undefined, design: draft.design, fields: draft.fields, lang, company })).data,
);
export const fetchCompanySignature = createApiThunk<{ company: EmailSignatureCompany }, void>("signature/company", "admin", async () => (await api.get("/admin/settings/email-signature")).data);
export const saveCompanySignature = createApiThunk<{ company: EmailSignatureCompany }, EmailSignatureCompany>(
  "signature/saveCompany",
  "admin",
  async (body) => (await api.put("/admin/settings/email-signature", body)).data,
);
export const fetchComposerSignature = createApiThunk<ComposerSignature, { mailbox_id: number; mode: "new" | "reply"; to: string[]; lang?: "en" | "es" }>(
  "signature/composer",
  "admin",
  async (body) => (await api.post("/admin/mail/signature", body)).data,
);

type State = { busy: boolean; error: string | null; company: EmailSignatureCompany | null };
const slice = createSlice({
  name: "emailSignature",
  initialState: { busy: false, error: null, company: null } as State,
  reducers: {},
  extraReducers: (b) => {
    for (const t of [saveSignature, saveCompanySignature]) {
      b.addCase(t.pending, (s) => {
        s.busy = true;
        s.error = null;
      }).addCase(t.rejected, (s, a) => {
        s.busy = false;
        s.error = a.payload || "errors.server";
      });
    }
    b.addCase(saveSignature.fulfilled, (s) => {
      s.busy = false;
    })
      .addCase(saveCompanySignature.fulfilled, (s, a) => {
        s.busy = false;
        s.company = a.payload.company;
      })
      .addCase(fetchCompanySignature.fulfilled, (s, a) => {
        s.company = a.payload.company;
      });
  },
});
export default slice.reducer;
