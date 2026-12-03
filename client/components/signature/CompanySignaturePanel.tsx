import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Building2 } from "lucide-react";
import type { EmailSignatureCompany, EmailSignatureDesign } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCompanySignature, previewSignature, saveCompanySignature } from "@/store/slices/emailSignatureSlice";
import { BusyButton, ErrorNote } from "@/components/portal/kit";
import SignaturePreview from "@/components/signature/SignaturePreview";
import { SIG_DESIGNS } from "@/components/signature/SignatureBuilder";

/**
 * Settings → Email signatures (super admins): the design everyone gets until they make their own, the
 * small legal line (EN / ES) and an optional promo banner under every full signature.
 */
export default function CompanySignaturePanel({ className }: { className?: string }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { company, busy, error } = useAppSelector((s) => s.emailSignature);
  const [f, setF] = useState<EmailSignatureCompany | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    void dispatch(fetchCompanySignature());
  }, [dispatch]);
  useEffect(() => setF(company), [company]);
  useEffect(() => {
    if (!f) return;
    const id = window.setTimeout(() => {
      void dispatch(previewSignature({ owner: "me", draft: { design: (f.default_design || "classic") as EmailSignatureDesign, fields: { title_en: "", title_es: "", phone: "", website: "", name: "", show_photo: false, show_logo: true, show_booking: true, show_office_phone: true, show_mobile: true, show_address: true, linkedin: "", instagram: "", facebook: "" } }, lang: "en", company: f })).then((r) => {
        if (previewSignature.fulfilled.match(r)) setHtml(r.payload.full);
      });
    }, 400);
    return () => window.clearTimeout(id);
  }, [JSON.stringify(f)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return null;
  const set = (patch: Partial<EmailSignatureCompany>) => {
    setSaved(false);
    setF({ ...f, ...patch });
  };
  return (
    <section className={className} id="email-signatures">
      <div className="pf-section-head">
        <h2 className="pf-h2">
          <Building2 size={17} aria-hidden /> {t("signature.companyTitle")}
        </h2>
      </div>
      <p className="pf-hint">{t("signature.companyLead")}</p>
      <div className="gw-sig-grid">
        <div className="pf-form">
          <label className="pf-field">
            <span>{t("signature.companyDefault")}</span>
            <select value={f.default_design} onChange={(e) => set({ default_design: e.target.value as EmailSignatureDesign | "" })}>
              <option value="">{t("signature.companyDefaultNone")}</option>
              {SIG_DESIGNS.map((d) => (
                <option key={d} value={d}>
                  {t(`signature.design_${d}`)}
                </option>
              ))}
            </select>
          </label>
          <div className="pf-form-grid">
            <label className="pf-field">
              <span>{t("signature.officePhone")}</span>
              <input type="tel" value={f.office_phone} maxLength={40} onChange={(e) => set({ office_phone: e.target.value })} />
            </label>
            <label className="pf-field">
              <span>{t("signature.officeAddress")}</span>
              <input value={f.office_address} maxLength={200} onChange={(e) => set({ office_address: e.target.value })} />
            </label>
          </div>
          <label className="pf-field">
            <span>{t("signature.legalEn")}</span>
            <textarea rows={2} maxLength={400} value={f.legal_en} onChange={(e) => set({ legal_en: e.target.value })} />
          </label>
          <label className="pf-field">
            <span>{t("signature.legalEs")}</span>
            <textarea rows={2} maxLength={400} value={f.legal_es} onChange={(e) => set({ legal_es: e.target.value })} />
          </label>
          <label className="gw-check">
            <input type="checkbox" checked={f.banner_on} onChange={(e) => set({ banner_on: e.target.checked })} />
            <span>{t("signature.bannerOn")}</span>
          </label>
          {f.banner_on ? (
            <div className="pf-form-grid">
              <label className="pf-field">
                <span>{t("signature.bannerImage")}</span>
                <input type="url" value={f.banner_image_url} placeholder="https://" onChange={(e) => set({ banner_image_url: e.target.value })} />
              </label>
              <label className="pf-field">
                <span>{t("signature.bannerLink")}</span>
                <input type="url" value={f.banner_link_url} placeholder="https://" onChange={(e) => set({ banner_link_url: e.target.value })} />
              </label>
              <label className="pf-field">
                <span>{t("signature.bannerAlt")}</span>
                <input value={f.banner_alt} maxLength={120} onChange={(e) => set({ banner_alt: e.target.value })} />
              </label>
            </div>
          ) : null}
          <ErrorNote error={error} />
          <div className="pf-actions">
            <BusyButton
              tone="gold"
              label={t("pf.save")}
              busy={busy}
              onClick={() => void dispatch(saveCompanySignature(f)).then((r) => saveCompanySignature.fulfilled.match(r) && setSaved(true))}
            />
            {saved ? <span className="pf-success-inline">{t("pf.saved")}</span> : null}
          </div>
        </div>
        <div className="gw-sig-preview-wrap">{html ? <SignaturePreview html={html} title={t("signature.preview")} /> : <div className="gw-sig-preview is-loading" />}</div>
      </div>
    </section>
  );
}
