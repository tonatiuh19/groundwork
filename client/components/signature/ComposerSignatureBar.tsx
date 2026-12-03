import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, PenLine } from "lucide-react";
import type { ComposerSignature, EmailSignatureVariant } from "@shared/api";
import { useAppDispatch } from "@/store/hooks";
import { fetchComposerSignature } from "@/store/slices/emailSignatureSlice";
import SignaturePreview from "@/components/signature/SignaturePreview";
import { cn } from "@/lib/cn";
import { Link } from "react-router-dom";
import { useAdminCan } from "@/hooks/useAdminCan";

type Choice = { variant: EmailSignatureVariant; lang: "en" | "es" };

/**
 * Composer: which signature goes on this email. Defaults come from the sender's settings (new vs reply)
 * and the recipient's language in the CRM; staff switch Full / Short / None and EN / ES, and can peek.
 */
export default function ComposerSignatureBar({
  mailboxId,
  personal,
  mode,
  to,
  value,
  onChange,
}: {
  mailboxId: number;
  /** The sender's own mailbox (its signature lives in their Profile) vs a shared one (Mail → Mailboxes). */
  personal: boolean;
  mode: "new" | "reply";
  to: string[];
  value: Choice | null;
  onChange: (c: Choice) => void;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [data, setData] = useState<ComposerSignature | null>(null);
  const [open, setOpen] = useState(false);
  const canManage = useAdminCan("mail.manage");
  const toKey = to.join(",");
  // Defaults (and the detected language) load once per mailbox / mode; recipients only matter until staff pick.
  useEffect(() => {
    const id = window.setTimeout(() => {
      void dispatch(fetchComposerSignature({ mailbox_id: mailboxId, mode, to, lang: value?.lang })).then((r) => {
        if (!fetchComposerSignature.fulfilled.match(r)) return;
        setData(r.payload);
        if (!value) onChange({ variant: r.payload.default_variant, lang: r.payload.lang });
      });
    }, 300);
    return () => window.clearTimeout(id);
  }, [mailboxId, mode, value?.lang, value ? "" : toKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !value) return null;
  // Nothing set up yet: say so and point to where it's made, instead of hiding the option.
  if (!data.full && !data.short) {
    return (
      <div className="gw-mail-sigbar is-empty">
        <div className="gw-mail-sigbar__row">
          <span className="gw-mail-sigbar__label">
            <PenLine size={14} aria-hidden /> {t("signature.composerLabel")}
          </span>
          <span className="pf-muted">{t("signature.noneYet")}</span>
          {personal ? (
            <Link className="pf-btn pf-btn--sm gw-mail-sigbar__peek" to="/admin/profile#email-signature">
              {t("signature.createMine")}
            </Link>
          ) : canManage ? (
            <span className="pf-hint gw-mail-sigbar__peek">{t("signature.createShared")}</span>
          ) : (
            <span className="pf-hint gw-mail-sigbar__peek">{t("signature.askAdmin")}</span>
          )}
        </div>
      </div>
    );
  }
  const html = value.variant === "full" ? data.full : value.variant === "short" ? data.short : null;
  return (
    <div className="gw-mail-sigbar">
      <div className="gw-mail-sigbar__row">
        <span className="gw-mail-sigbar__label">
          <PenLine size={14} aria-hidden /> {t("signature.composerLabel")}
        </span>
        <div className="gw-addendum-lang" role="radiogroup" aria-label={t("signature.version")}>
          {(data.designed ? (["full", "short", "none"] as const) : (["full", "none"] as const)).map((v) => (
            <button key={v} type="button" role="radio" aria-checked={value.variant === v} className={value.variant === v ? "is-on" : undefined} onClick={() => onChange({ ...value, variant: v })}>
              {t(`signature.variant_${v}`)}
            </button>
          ))}
        </div>
        {data.designed && value.variant !== "none" ? (
          <div className="gw-addendum-lang" role="radiogroup" aria-label={t("signature.language")}>
            {(["en", "es"] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={value.lang === l} className={value.lang === l ? "is-on" : undefined} onClick={() => onChange({ ...value, lang: l })}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        ) : null}
        {html ? (
          <button type="button" className={cn("pf-btn pf-btn--sm gw-mail-sigbar__peek", open && "is-open")} aria-expanded={open} onClick={() => setOpen(!open)}>
            {t("signature.peek")} <ChevronDown size={13} aria-hidden />
          </button>
        ) : null}
      </div>
      {open && html ? <SignaturePreview html={html} title={t("signature.preview")} /> : null}
    </div>
  );
}
