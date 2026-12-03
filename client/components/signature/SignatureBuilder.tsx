import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, PenLine } from "lucide-react";
import type { EmailSignature, EmailSignatureDesign, EmailSignatureFields, EmailSignatureVariant } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchSignature, previewSignature, saveSignature, type SigOwner } from "@/store/slices/emailSignatureSlice";
import { BusyButton, ErrorNote } from "@/components/portal/kit";
import SignaturePreview from "@/components/signature/SignaturePreview";
import { cn } from "@/lib/cn";

export const SIG_DESIGNS: EmailSignatureDesign[] = ["classic", "modern", "bold", "compact", "minimal"];
const EMPTY: EmailSignatureFields = { title_en: "", title_es: "", phone: "", website: "", name: "", show_photo: false, show_logo: true, show_booking: true, show_office_phone: true, show_mobile: true, show_address: true, linkedin: "", instagram: "", facebook: "" };

/**
 * Signature builder: pick a Groundwork design, fill the fields (EN / ES titles, phone, socials, photo,
 * logo, booking button), see the full and short versions live, and choose what new emails and replies
 * use by default. Used in Profile (my signature) and Mail → Mailboxes (shared mailbox).
 */
export default function SignatureBuilder({ owner, showName }: { owner: SigOwner; showName?: boolean }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { busy, error } = useAppSelector((s) => s.emailSignature);
  const [sig, setSig] = useState<EmailSignature | null>(null);
  const [lang, setLang] = useState<"en" | "es">("en");
  const [variant, setVariant] = useState<"full" | "short">("full");
  const [preview, setPreview] = useState<{ full: string; short: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const key = owner.owner === "me" ? "me" : `mb-${owner.mailboxId}`;

  useEffect(() => {
    void dispatch(fetchSignature(owner)).then((r) => {
      if (fetchSignature.fulfilled.match(r)) {
        const s = r.payload.signature;
        setSig(s ?? { design: r.payload.company_default || "classic", fields: EMPTY, default_new: "full", default_reply: "short" });
      }
    });
  }, [dispatch, key]); // eslint-disable-line react-hooks/exhaustive-deps

  const draftKey = useMemo(() => JSON.stringify([sig?.design, sig?.fields, lang]), [sig?.design, sig?.fields, lang]);
  useEffect(() => {
    if (!sig) return;
    const id = window.setTimeout(() => {
      void dispatch(previewSignature({ ...owner, draft: { design: sig.design, fields: sig.fields }, lang } as Parameters<typeof previewSignature>[0])).then((r) => {
        if (previewSignature.fulfilled.match(r)) setPreview(r.payload);
      });
    }, 350);
    return () => window.clearTimeout(id);
  }, [draftKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!sig) return null;
  const setF = (patch: Partial<EmailSignatureFields>) => {
    setSaved(false);
    setSig({ ...sig, fields: { ...sig.fields, ...patch } });
  };
  const save = async () => {
    const r = await dispatch(saveSignature({ ...owner, body: sig } as Parameters<typeof saveSignature>[0]));
    if (saveSignature.fulfilled.match(r)) setSaved(true);
  };
  const text = (k: keyof EmailSignatureFields, labelKey: string, type = "text", placeholder?: string) => (
    <label className="pf-field">
      <span>{t(labelKey)}</span>
      <input type={type} value={String(sig.fields[k] ?? "")} placeholder={placeholder} maxLength={type === "url" ? 200 : 100} onChange={(e) => setF({ [k]: e.target.value } as Partial<EmailSignatureFields>)} />
    </label>
  );
  const toggle = (k: "show_photo" | "show_logo" | "show_booking" | "show_office_phone" | "show_mobile" | "show_address", labelKey: string) => (
    <label className="gw-check">
      <input type="checkbox" checked={sig.fields[k]} onChange={(e) => setF({ [k]: e.target.checked })} />
      <span>{t(labelKey)}</span>
    </label>
  );
  const variantSelect = (k: "default_new" | "default_reply", labelKey: string) => (
    <label className="pf-field">
      <span>{t(labelKey)}</span>
      <select value={sig[k]} onChange={(e) => (setSaved(false), setSig({ ...sig, [k]: e.target.value as EmailSignatureVariant }))}>
        {(["full", "short", "none"] as const).map((v) => (
          <option key={v} value={v}>
            {t(`signature.variant_${v}`)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="gw-sig-builder">
      <div className="gw-sig-designs" role="radiogroup" aria-label={t("signature.design")}>
        {SIG_DESIGNS.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={sig.design === d} className={cn("gw-sig-design", `is-${d}`, sig.design === d && "is-on")} onClick={() => (setSaved(false), setSig({ ...sig, design: d }))}>
            <span className="gw-sig-design__swatch" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <strong>{t(`signature.design_${d}`)}</strong>
            <small>{t(`signature.designHint_${d}`)}</small>
            {sig.design === d ? <Check size={14} className="gw-sig-design__check" aria-hidden /> : null}
          </button>
        ))}
      </div>

      <div className="gw-sig-grid">
        <div className="pf-form">
          {showName ? text("name", "signature.name") : null}
          <div className="pf-form-grid">
            {text("title_en", "signature.titleEn", "text", "ADU Program Director")}
            {text("title_es", "signature.titleEs", "text", "Director del Programa ADU")}
            {text("phone", "signature.mobilePhone", "tel")}
            {text("website", "signature.website", "url", "https://")}
          </div>
          <div className="pf-form-grid">
            {text("linkedin", "signature.linkedin", "url", "https://linkedin.com/in/…")}
            {text("instagram", "signature.instagram", "url", "https://instagram.com/…")}
            {text("facebook", "signature.facebook", "url", "https://facebook.com/…")}
          </div>
          <div className="gw-sig-toggles">
            {owner.owner === "me" ? toggle("show_photo", "signature.showPhoto") : null}
            {toggle("show_logo", "signature.showLogo")}
            {toggle("show_office_phone", "signature.showOfficePhone")}
            {toggle("show_mobile", "signature.showMobile")}
            {toggle("show_address", "signature.showAddress")}
            {toggle("show_booking", "signature.showBooking")}
          </div>
          <div className="pf-form-grid">
            {variantSelect("default_new", "signature.defaultNew")}
            {variantSelect("default_reply", "signature.defaultReply")}
          </div>
          <ErrorNote error={error} />
          <div className="pf-actions">
            <BusyButton tone="gold" icon={PenLine} label={t("signature.save")} busy={busy} onClick={() => void save()} />
            {saved ? <span className="pf-success-inline">{t("pf.saved")}</span> : null}
          </div>
        </div>

        <div className="gw-sig-preview-wrap">
          <div className="gw-sig-preview-bar">
            <div className="gw-addendum-lang" role="tablist" aria-label={t("signature.version")}>
              {(["full", "short"] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={variant === v} className={variant === v ? "is-on" : undefined} onClick={() => setVariant(v)}>
                  {t(`signature.variant_${v}`)}
                </button>
              ))}
            </div>
            <div className="gw-addendum-lang" role="tablist" aria-label={t("signature.language")}>
              {(["en", "es"] as const).map((l) => (
                <button key={l} type="button" role="tab" aria-selected={lang === l} className={lang === l ? "is-on" : undefined} onClick={() => setLang(l)}>
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          {preview ? <SignaturePreview html={variant === "full" ? preview.full : preview.short} title={t("signature.preview")} /> : <div className="gw-sig-preview is-loading" />}
          <p className="pf-hint">{t("signature.previewHint")}</p>
        </div>
      </div>
    </div>
  );
}
