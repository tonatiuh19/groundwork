import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, FileText, Image as ImageIcon, Trash2, UploadCloud } from "lucide-react";
import type { CityDetail, CityDocType } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { deleteCityDocument, uploadCityDocument } from "@/store/slices/cityPartnerSlice";
import { BusyButton, ErrorNote } from "@/components/portal/kit";
import DangerConfirmModal from "@/components/portal/DangerConfirmModal";
import { cn } from "@/lib/cn";

const DOC_TYPES: CityDocType[] = ["plans", "application", "city_comments", "approval", "other"];
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const MAX_BYTES = 25 * 1024 * 1024;

const sizeLabel = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/**
 * City → Documents (staff + City Pipeline role, never partners): plans submitted to the city and the
 * paperwork around them. Each file shows the exact date and time it was uploaded and by whom; the date it
 * went to the city and the round are optional. Files are private (secure 5-minute links to open them).
 */
export default function CityDocumentsPanel({ d }: { d: CityDetail }) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const { saving, error } = useAppSelector((s) => s.cityPartner);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState({ doc_type: "plans" as CityDocType, title: "", round_label: "", submitted_at: "", notes: "" });
  const [localError, setLocalError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const docs = d.documents ?? [];
  const when = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(i18n.language?.startsWith("es") ? "es-US" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" }).format(new Date(iso))
      : "";

  const pick = (f: File | null) => {
    setLocalError(null);
    if (f && !ACCEPT.split(",").includes(f.type)) return setLocalError("validation.documentFile");
    if (f && f.size > MAX_BYTES) return setLocalError("validation.documentTooLarge");
    setFile(f);
    if (f && !meta.title) setMeta((m) => ({ ...m, title: f.name.replace(/\.[^.]+$/, "") }));
  };
  const upload = async () => {
    if (!file) return;
    const r = await dispatch(
      uploadCityDocument({
        id: d.city.id,
        file,
        meta: { ...meta, submitted_at: meta.submitted_at ? new Date(meta.submitted_at).toISOString() : null },
      }),
    );
    if (uploadCityDocument.fulfilled.match(r)) {
      setFile(null);
      setMeta({ doc_type: "plans", title: "", round_label: "", submitted_at: "", notes: "" });
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="gw-city-docs">
      <p className="pf-hint">{t("cityDocs.lead")}</p>
      <div className="gw-city-docs__form">
        <label className={cn("gw-city-docs__drop", file && "has-file")}>
          <UploadCloud size={22} aria-hidden />
          <span>{file ? `${file.name} · ${sizeLabel(file.size)}` : t("cityDocs.pick")}</span>
          <small>{t("cityDocs.pickHint")}</small>
          <input ref={fileRef} type="file" accept={ACCEPT} onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        </label>
        <div className="pf-form-grid">
          <label className="pf-field">
            <span>{t("cityDocs.type")}</span>
            <select value={meta.doc_type} onChange={(e) => setMeta({ ...meta, doc_type: e.target.value as CityDocType })}>
              {DOC_TYPES.map((k) => (
                <option key={k} value={k}>
                  {t(`cityDocs.type_${k}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="pf-field">
            <span>{t("cityDocs.title")}</span>
            <input value={meta.title} maxLength={200} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
          </label>
          <label className="pf-field">
            <span>{t("cityDocs.round")}</span>
            <input value={meta.round_label} maxLength={60} placeholder={t("cityDocs.roundPlaceholder")} onChange={(e) => setMeta({ ...meta, round_label: e.target.value })} />
          </label>
          <label className="pf-field">
            <span>{t("cityDocs.submittedAt")}</span>
            <input type="datetime-local" value={meta.submitted_at} onChange={(e) => setMeta({ ...meta, submitted_at: e.target.value })} />
          </label>
        </div>
        <label className="pf-field">
          <span>{t("cityDocs.notes")}</span>
          <textarea rows={2} maxLength={1000} value={meta.notes} onChange={(e) => setMeta({ ...meta, notes: e.target.value })} />
        </label>
        <ErrorNote error={localError || error} />
        <div className="pf-actions">
          <BusyButton tone="gold" icon={UploadCloud} label={t("cityDocs.upload")} busyLabel={t("cityDocs.uploading")} busy={saving} disabled={!file} onClick={() => void upload()} />
        </div>
      </div>

      {!docs.length ? <p className="pf-muted">{t("cityDocs.none")}</p> : null}
      <ul className="gw-city-docs__list">
        {docs.map((doc) => (
          <li key={doc.id} className="gw-city-doc">
            <span className="gw-city-doc__icon" aria-hidden>
              {doc.content_type === "application/pdf" ? <FileText size={18} /> : <ImageIcon size={18} />}
            </span>
            <div className="gw-city-doc__main">
              <strong>{doc.title}</strong>
              <span className="gw-city-doc__tags">
                <span className="gw-city-doc__tag">{t(`cityDocs.type_${doc.doc_type}`)}</span>
                {doc.round_label ? <span className="gw-city-doc__tag">{doc.round_label}</span> : null}
              </span>
              <small>{t("cityDocs.uploadedBy", { when: when(doc.uploaded_at), name: doc.by_name || "" })}</small>
              {doc.submitted_at ? <small>{t("cityDocs.submittedOn", { when: when(doc.submitted_at) })}</small> : null}
              {doc.notes ? <small className="pf-muted">{doc.notes}</small> : null}
              <small className="pf-muted">
                {doc.file_name} · {sizeLabel(doc.size_bytes)}
              </small>
            </div>
            <div className="gw-city-doc__actions">
              <a className="pf-btn pf-btn--sm" href={`/api/admin/city-pipeline/${d.city.id}/documents/${doc.id}/file`} target="_blank" rel="noreferrer">
                <Download size={13} aria-hidden /> {t("cityDocs.open")}
              </a>
              {doc.can_delete ? (
                <button type="button" className="pf-btn pf-btn--sm pf-btn--danger" aria-label={t("cityDocs.delete")} onClick={() => setRemoving(doc.id)}>
                  <Trash2 size={13} aria-hidden />
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>

      <DangerConfirmModal
        open={removing !== null}
        titleKey="cityDocs.deleteTitle"
        confirmLabel={t("cityDocs.delete")}
        busy={saving}
        error={error}
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing == null) return;
          const r = await dispatch(deleteCityDocument({ id: d.city.id, docId: removing }));
          if (deleteCityDocument.fulfilled.match(r)) setRemoving(null);
        }}
      >
        <p>{t("cityDocs.deleteBody")}</p>
      </DangerConfirmModal>
    </div>
  );
}
