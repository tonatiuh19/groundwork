import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EmailSignatureVariant } from "@shared/api";
import ComposerSignatureBar from "@/components/signature/ComposerSignatureBar";
import { Check, Forward, Paperclip, Reply, ReplyAll, Send, Trash2, X } from "lucide-react";
import type { Mailbox, MailDraft, MailDraftMode, MailMessage, MailOutAttachment, MailSendBody } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { clearMailErrors, discardMailDraft, saveMailDraft, sendMail, uploadMailAttachment } from "@/store/slices/mailSlice";
import { BusyButton, ErrorNote } from "@/components/portal/kit";
import { SideDrawer } from "@/components/portal/SideDrawer";
import RichEditor from "./RichEditor";
import ImproveWithAiButton from "@/components/ai/ImproveWithAiButton";
import RecipientInput from "./RecipientInput";
import { formatBytes } from "./mailFormat";
import TemplatePicker from "./TemplatePicker";

/** What the composer is doing; `draft` resumes a saved draft. */
export type ComposeMode = {
  kind: MailDraftMode;
  mailboxId?: number | null;
  to?: string[];
  subject?: string | null;
  /** The message replied to / forwarded (for default recipients). */
  message?: MailMessage | null;
  sourceId?: number | null;
  draft?: MailDraft | null;
};

/** Attached files per email (matches the server); bigger sets can go as secure download links. */
const MAX_BYTES = 35 * 1024 * 1024;
/** One file (attached or as a link). */
const MAX_FILE_BYTES = 150 * 1024 * 1024;
const AUTOSAVE_MS = 2500;
type FileItem = MailOutAttachment & { size: number; uploading?: boolean };
const sizeOf = (b64: string) => Math.floor((b64.length * 3) / 4);
const outFiles = (files: FileItem[], asLink: boolean): MailOutAttachment[] =>
  files
    .filter((f) => !f.uploading)
    .map(({ name, content_type, base64, pathname, size }) => (pathname ? { name, content_type, pathname, size, as_link: asLink } : { name, content_type, base64 }));
const plainText = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
const prefixed = (prefix: "RE" | "FW", s: string) => (new RegExp(`^${prefix}:`, "i").test(s) ? s : `${prefix}: ${s}`);

/**
 * Compose / reply / forward panel: from, to, cc, subject, rich body, attachments,
 * signature preview. Autosaves a draft (CRM + Outlook Drafts) while typing; Discard removes it.
 */
export default function MailComposer({
  open,
  mode,
  mailboxes,
  scoped = false,
  onClose,
  onSent,
}: {
  open: boolean;
  mode: ComposeMode | null;
  mailboxes: Mailbox[];
  /** City Pipeline-only staff: replies only, no CRM templates or record search. */
  scoped?: boolean;
  onClose: () => void;
  onSent: (threadId: number | null, dryRun: boolean) => void;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { sending, sendError } = useAppSelector((s) => s.mail);
  const senders = useMemo(() => mailboxes.filter((m) => m.can_send && m.mail_sync_enabled), [mailboxes]);
  const kind: MailDraftMode = mode?.kind ?? "new";
  const isReply = kind === "reply" || kind === "replyAll";
  const sourceId = mode?.draft?.source_message_id ?? mode?.message?.id ?? mode?.sourceId ?? null;
  const [from, setFrom] = useState<number>(0);
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [initialHtml, setInitialHtml] = useState("");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  /** Over the attach limit: send uploaded files as secure download links instead. */
  const [asLink, setAsLink] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [draftId, setDraftId] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [dirty, setDirty] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  /** Default recipients for a reply (sent as "reply to sender" when unchanged). */
  const defaultTo = useRef<string[]>([]);

  useEffect(() => {
    if (!open || !mode) return;
    dispatch(clearMailErrors());
    setFileError(null);
    setDirty(false);
    setSaveState(mode.draft ? "saved" : "idle");
    setResetKey((k) => k + 1);
    const d = mode.draft;
    const own = mailboxes.find((m) => m.id === (d?.mailbox_id ?? mode.mailboxId))?.email.toLowerCase();
    const m = mode.message;
    const back = m ? (m.direction === "inbound" ? [m.from_email || ""] : m.to.map((x) => x.email)).filter(Boolean) : [];
    defaultTo.current = mode.kind === "reply" || mode.kind === "replyAll" ? back : [];
    setDraftId(d?.id ?? null);
    setFrom(
      d?.mailbox_id ?? (mode.mailboxId && senders.some((x) => x.id === mode.mailboxId) ? mode.mailboxId : senders[0]?.id || 0),
    );
    if (d) {
      setTo(d.to);
      setCc(d.cc);
      setShowCc(d.cc.length > 0);
      setSubject(d.subject);
      setInitialHtml(d.html);
      setHtml(d.html);
      setFiles(d.attachments.map((a) => ({ ...a, size: a.pathname ? Number(a.size) || 0 : sizeOf(a.base64 || "") })));
      setAsLink(d.attachments.some((a) => a.as_link));
      return;
    }
    setInitialHtml("");
    setHtml("");
    setFiles([]);
    setAsLink(false);
    const base = mode.subject || "";
    if (mode.kind === "new") {
      setTo(mode.to ?? []);
      setCc([]);
      setShowCc(false);
      setSubject(base);
    } else if (mode.kind === "forward") {
      setTo([]);
      setCc([]);
      setShowCc(false);
      setSubject(prefixed("FW", base));
    } else {
      setTo(back);
      const others = mode.kind === "replyAll" && m ? [...m.to, ...m.cc].map((x) => x.email).filter((e) => e && e !== own && !back.includes(e)) : [];
      setCc(others);
      setShowCc(others.length > 0);
      setSubject(prefixed("RE", base));
    }
  }, [open, mode, dispatch, senders, mailboxes]);

  const box = mailboxes.find((m) => m.id === from);
  // Signature for this email (Full / Short / None + language); null until the composer bar loads it.
  const [sigChoice, setSigChoice] = useState<{ variant: EmailSignatureVariant; lang: "en" | "es" } | null>(null);
  useEffect(() => {
    if (open) setSigChoice(null);
  }, [open, mode]);
  /** For {{first_name}} in templates: who the email is going to. */
  const recipientName = String(mode?.message?.direction === "inbound" ? mode?.message?.from_name || "" : "").trim();
  const total = files.reduce((n, f) => n + f.size, 0);
  const uploading = files.some((f) => f.uploading);
  // Legacy base64 files can't become links; only uploaded ones can.
  const overLimit = total > MAX_BYTES;
  const blocked = uploading || (overLimit && !asLink);
  const empty = !plainText(html);
  const hasContent = !empty || to.length > 0 || (kind === "new" && subject.trim().length > 0) || files.length > 0;

  const persist = useCallback(async () => {
    if (!box || !hasContent) return null;
    setSaveState("saving");
    const r = await dispatch(
      saveMailDraft({
        id: draftId,
        mailbox_id: box.id,
        mode: kind,
        source_message_id: kind === "new" ? null : sourceId,
        to,
        cc: showCc ? cc : [],
        subject,
        html,
        attachments: outFiles(files, asLink),
      }),
    );
    if (saveMailDraft.fulfilled.match(r)) {
      setDraftId(r.payload.draft.id);
      setSaveState("saved");
      setDirty(false);
      return r.payload.draft.id;
    }
    setSaveState("idle");
    return null;
  }, [box, hasContent, dispatch, draftId, kind, sourceId, to, cc, showCc, subject, html, files, asLink]);

  // Autosave a moment after the last change.
  useEffect(() => {
    if (!open || !dirty || sending) return;
    const id = window.setTimeout(() => void persist(), AUTOSAVE_MS);
    return () => window.clearTimeout(id);
  }, [open, dirty, sending, persist]);
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
    setSaveState("idle");
  };

  const close = async () => {
    if (dirty && hasContent && !sending) await persist();
    onClose();
  };
  const discard = async () => {
    if (draftId) await dispatch(discardMailDraft(draftId));
    setDirty(false);
    onClose();
  };

  const addFiles = async (list: FileList | null) => {
    if (!list || !box) return;
    setFileError(null);
    const picked = Array.from(list);
    if (fileRef.current) fileRef.current.value = "";
    for (const f of picked) {
      if (f.size > MAX_FILE_BYTES) {
        setFileError(t("mail.fileTooBig", { name: f.name }));
        continue;
      }
      const key = `${Date.now()}-${Math.random()}`;
      const item: FileItem = { name: f.name, content_type: f.type || "application/octet-stream", size: f.size, uploading: true, pathname: key };
      setFiles((cur) => [...cur, item]);
      const r = await dispatch(uploadMailAttachment({ mailbox_id: box.id, file: f }));
      if (uploadMailAttachment.fulfilled.match(r)) {
        setFiles((cur) => cur.map((x) => (x.pathname === key ? { ...x, pathname: r.payload.pathname, uploading: false } : x)));
        setDirty(true);
      } else {
        setFiles((cur) => cur.filter((x) => x.pathname !== key));
        setFileError(t("mail.uploadFailed", { name: f.name }));
      }
    }
  };

  const send = async () => {
    if (!box) return;
    const body: MailSendBody = {
      mailbox_id: box.id,
      to,
      cc: showCc ? cc : [],
      subject: kind === "new" ? subject.trim() : "",
      html,
      reply_to_message_id: isReply ? sourceId : null,
      reply_all: kind === "replyAll",
      forward_message_id: kind === "forward" ? sourceId : null,
      draft_id: draftId,
      attachments: outFiles(files, asLink),
      ...(sigChoice ? { signature: sigChoice } : {}),
    };
    // A reply goes back to the sender unless staff changed the recipients.
    if (isReply && JSON.stringify(to) === JSON.stringify(defaultTo.current) && !(showCc && cc.length)) body.to = [];
    const r = await dispatch(sendMail(body));
    if (sendMail.fulfilled.match(r)) {
      setDirty(false);
      onSent(r.payload.thread_id, r.payload.dry_run);
    }
  };

  const titleKey = { new: "mail.newMessage", reply: "mail.reply", replyAll: "mail.replyAll", forward: "mail.forward" }[kind];
  const TitleIcon = { new: Send, reply: Reply, replyAll: ReplyAll, forward: Forward }[kind];
  const needsTo = kind === "new" || kind === "forward";
  return (
    <SideDrawer
      open={open}
      onClose={() => void close()}
      busy={sending}
      icon={<TitleIcon size={18} />}
      title={t(titleKey)}
      subtitle={box ? t("mail.fromLine", { email: box.email }) : undefined}
      footer={
        <div className="gw-mail-compose__foot">
          <div className="gw-mail-compose__attach">
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => void addFiles(e.target.files)} />
            <button type="button" className="pf-btn pf-btn--sm" onClick={() => fileRef.current?.click()} disabled={sending}>
              <Paperclip size={14} aria-hidden /> {t("mail.attach")}
            </button>
            <ImproveWithAiButton
              value={html}
              kind="email"
              disabled={sending}
              onChange={(next) => {
                setInitialHtml(next);
                setHtml(next);
                setResetKey((k) => k + 1);
                setDirty(true);
              }}
            />
            {!scoped ? (
            <TemplatePicker
              firstName={recipientName.split(" ")[0] || null}
              lastName={recipientName.split(" ").slice(1).join(" ") || null}
              onPick={(tpl) => {
                if (kind === "new" && tpl.subject && !subject.trim()) setSubject(tpl.subject);
                const next = empty ? tpl.html : `${html}${tpl.html}`;
                setInitialHtml(next);
                setHtml(next);
                setResetKey((k) => k + 1);
                setDirty(true);
              }}
            />
            ) : null}
            {draftId || hasContent ? (
              <button type="button" className="pf-btn pf-btn--sm gw-mail-compose__discard" onClick={() => void discard()} disabled={sending}>
                <Trash2 size={14} aria-hidden /> {t("mail.discardDraft")}
              </button>
            ) : null}
            <span className="gw-mail-compose__saved" aria-live="polite">
              {saveState === "saving" ? t("mail.draftSaving") : saveState === "saved" ? (
                <>
                  <Check size={12} aria-hidden /> {t("mail.draftSaved")}
                </>
              ) : null}
            </span>
          </div>
          <div className="pf-actions">
            <button type="button" className="pf-btn" onClick={() => void close()} disabled={sending}>
              {t("pf.close")}
            </button>
            <BusyButton
              tone="gold"
              icon={Send}
              label={t("mail.send")}
              busyLabel={t("mail.sending")}
              busy={sending}
              disabled={!box || empty || blocked || (needsTo && !to.length) || (kind === "new" && !subject.trim())}
              onClick={() => void send()}
            />
          </div>
        </div>
      }
    >
      <div className="gw-mail-compose">
        <ErrorNote error={sendError} />
        {!senders.length ? <p className="gw-onboard-note">{t("mail.noSender")}</p> : null}
        {kind === "new" && senders.length > 1 ? (
          <label className="pf-field">
            <span>{t("mail.from")}</span>
            <select value={from} onChange={(e) => touch(setFrom)(Number(e.target.value))}>
              {senders.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.display_name ? `${m.display_name} <${m.email}>` : m.email}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <RecipientInput label={t("mail.to")} value={to} onChange={touch(setTo)} autoFocus={needsTo && !to.length} searchCrm={!scoped} />
        {showCc ? (
          <RecipientInput label={t("mail.cc")} value={cc} onChange={touch(setCc)} searchCrm={!scoped} />
        ) : (
          <button type="button" className="gw-linkbtn gw-mail-compose__cc" onClick={() => setShowCc(true)}>
            {t("mail.addCc")}
          </button>
        )}
        {kind === "new" ? (
          <label className="pf-field">
            <span>{t("mail.subject")}</span>
            <input value={subject} maxLength={400} onChange={(e) => touch(setSubject)(e.target.value)} />
          </label>
        ) : (
          <p className="gw-mail-compose__subject">{subject}</p>
        )}
        {kind === "forward" ? <p className="pf-hint">{t("mail.forwardHint")}</p> : null}
        {isReply ? <p className="pf-hint">{t("mail.replyHint")}</p> : null}
        <RichEditor resetKey={resetKey} initialHtml={initialHtml} onChange={touch(setHtml)} ariaLabel={t("mail.body")} placeholder={t("mail.bodyPlaceholder")} minHeight={220} />
        {files.length ? (
          <ul className="gw-mail-files">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                <Paperclip size={13} aria-hidden /> <span>{f.name}</span> <small>{f.uploading ? t("mail.uploading") : formatBytes(f.size)}</small>
                <button
                  type="button"
                  aria-label={t("picker.remove", { name: f.name })}
                  onClick={() => {
                    setFiles(files.filter((_, j) => j !== i));
                    setDirty(true);
                  }}
                >
                  <X size={13} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {total > 0 ? <p className="pf-hint">{t(asLink ? "mail.linkTotal" : "mail.attachTotal", { size: formatBytes(total) })}</p> : null}
        {overLimit || asLink ? (
          <div className={`gw-mail-linkmode${overLimit && !asLink ? " gw-mail-linkmode--warn" : ""}`} role="status">
            {overLimit && !asLink ? <p>{t("mail.overLimit", { size: formatBytes(MAX_BYTES) })}</p> : null}
            <label className="gw-mail-linkmode__toggle">
              <input
                type="checkbox"
                checked={asLink}
                disabled={sending || files.some((f) => !f.pathname)}
                onChange={(e) => {
                  setAsLink(e.target.checked);
                  setDirty(true);
                }}
              />
              <span>{t("mail.sendAsLink")}</span>
            </label>
            <p className="pf-hint">{t("mail.sendAsLinkHint")}</p>
          </div>
        ) : null}
        <ErrorNote error={fileError} />
        {box ? <ComposerSignatureBar mailboxId={box.id} personal={box.kind === "personal"} mode={isReply || kind === "forward" ? "reply" : "new"} to={to} value={sigChoice} onChange={setSigChoice} /> : null}
      </div>
    </SideDrawer>
  );
}
