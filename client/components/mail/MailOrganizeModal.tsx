import { useEffect, useState } from "react";
import { MapPin, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { MailRule, MailRuleEngine } from "@shared/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { createMailFolder, createMailRule, deleteMailFolder, deleteMailRule, fetchMailFolders, fetchMailRules, renameMailFolder, toggleMailRule, updateMailRule } from "@/store/slices/mailSlice";
import { fetchAdminCities } from "@/store/slices/citiesSlice";
import { BusyButton, ErrorNote, Modal, SegmentedTabs } from "@/components/portal/kit";
import { MultiSearchPicker } from "@/components/portal/SearchPickers";
import { folderLabel } from "./mailFormat";

const PERSON_KINDS = ["any_crm", "client", "lead", "affiliate", "contractor", "contact", "city_contact"];
/** New subfolders stay within this many levels (matches the server's MAIL_FOLDER_DEPTH). */
const MAX_FOLDER_DEPTH = 3;
const blankRule = { name: "", from: "", subject: "", person_kind: "", city_id: null as number | null, folder_id: "", mark_read: false };

/** Folders and rules for one mailbox. Folders are real Outlook folders; rules run in Outlook or the CRM. */
export default function MailOrganizeModal({ mailboxId, canEdit, onClose }: { mailboxId: number; canEdit: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const folders = useAppSelector((s) => s.mail.folders[mailboxId]) || [];
  const { rules, rulesOutlookError, organizeBusy, organizeError } = useAppSelector((s) => s.mail);
  const cities = useAppSelector((s) => s.cities.adminList).filter((c) => !c.archived);
  const [tab, setTab] = useState<"folders" | "rules">("folders");
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [engine, setEngine] = useState<MailRuleEngine>("outlook");
  const [rule, setRule] = useState(blankRule);
  // The rule being edited (same form as Add; the engine can't change).
  const [editingRule, setEditingRule] = useState<MailRule | null>(null);

  useEffect(() => {
    void dispatch(fetchMailFolders(mailboxId));
    void dispatch(fetchMailRules(mailboxId));
    void dispatch(fetchAdminCities());
  }, [dispatch, mailboxId]);

  const addFolder = async () => {
    const r = await dispatch(createMailFolder({ mailbox_id: mailboxId, name: name.trim(), parent_id: parentId ? Number(parentId) : null }));
    if (createMailFolder.fulfilled.match(r)) setName("");
  };
  const resetRule = () => {
    setRule(blankRule);
    setEditingRule(null);
  };
  const startEdit = (r: MailRule) => {
    setEditingRule(r);
    setEngine(r.engine);
    setRule({ name: r.name, from: r.from || "", subject: r.subject || "", person_kind: r.person_kind || "", city_id: r.city_id, folder_id: r.folder_id ? String(r.folder_id) : "", mark_read: r.mark_read });
  };
  const saveRule = async () => {
    const body = {
      mailbox_id: mailboxId,
      engine,
      name: rule.name.trim(),
      from: rule.from.trim() || undefined,
      subject: rule.subject.trim() || undefined,
      person_kind: engine === "crm" && rule.person_kind ? rule.person_kind : undefined,
      city_id: engine === "crm" && rule.person_kind === "city_contact" ? rule.city_id : null,
      folder_id: Number(rule.folder_id),
      mark_read: rule.mark_read,
    };
    const r = editingRule ? await dispatch(updateMailRule({ ...body, id: editingRule.id })) : await dispatch(createMailRule(body));
    if (createMailRule.fulfilled.match(r) || updateMailRule.fulfilled.match(r)) {
      resetRule();
      void dispatch(fetchMailRules(mailboxId));
    }
  };
  const hasCondition = Boolean(rule.from.trim() || rule.subject.trim() || (engine === "crm" && rule.person_kind));
  const folderName = (id: number | null) => {
    const f = folders.find((x) => x.id === id);
    return f ? folderLabel(f) : t("mail.organize.unknownFolder");
  };

  return (
    <Modal open titleKey="mail.organize.title" onClose={onClose}>
      <div className="pf-form gw-mail-org">
        <SegmentedTabs<"folders" | "rules">
          value={tab}
          onChange={setTab}
          ariaLabel={t("mail.organize.title")}
          options={[
            { value: "folders", labelKey: "mail.organize.folders", count: folders.length || null },
            { value: "rules", labelKey: "mail.organize.rules", count: rules.length || null },
          ]}
        />
        <ErrorNote error={organizeError} />
        {tab === "folders" ? (
          <>
            <p className="pf-hint">{t("mail.organize.foldersHint")}</p>
            {canEdit ? (
              <div className="gw-mail-org__new">
                <label className="pf-field">
                  <span>{t("mail.organize.inside")}</span>
                  <select value={parentId} onChange={(e) => setParentId(e.target.value)}>
                    <option value="">{t("mail.organize.insideInbox")}</option>
                    {folders
                      .filter((f) => (f.depth || 1) < MAX_FOLDER_DEPTH)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {folderLabel(f)}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="gw-mail-org__add">
                  <input value={name} maxLength={120} placeholder={t("mail.organize.folderName")} aria-label={t("mail.organize.folderName")} onChange={(e) => setName(e.target.value)} />
                  <BusyButton tone="gold" icon={Plus} label={t("mail.organize.addFolder")} busy={organizeBusy} disabled={!name.trim()} onClick={() => void addFolder()} />
                </div>
              </div>
            ) : null}
            {!folders.length ? <p className="pf-hint">{t("mail.organize.noFolders")}</p> : null}
            <ul className="gw-mail-org__list">
              {folders.map((f) => (
                <li key={f.id} data-depth={Math.min(f.depth || 1, MAX_FOLDER_DEPTH)}>
                  {editing === f.id ? (
                    <div className="gw-mail-org__add">
                      <input value={editName} maxLength={120} aria-label={t("mail.organize.folderName")} onChange={(e) => setEditName(e.target.value)} />
                      <BusyButton
                        tone="gold"
                        label={t("pf.save")}
                        busy={organizeBusy}
                        disabled={!editName.trim()}
                        onClick={async () => {
                          const r = await dispatch(renameMailFolder({ id: f.id, mailbox_id: mailboxId, name: editName.trim() }));
                          if (renameMailFolder.fulfilled.match(r)) setEditing(null);
                        }}
                      />
                    </div>
                  ) : (
                    <>
                      <span className="gw-mail-org__main">
                        <strong>{f.name}</strong>
                        <small>{t("mail.organize.threadCount", { count: f.thread_count })}</small>
                      </span>
                      {canEdit ? (
                        <span className="gw-mail-org__acts">
                          <button
                            type="button"
                            className="pf-icon-btn"
                            aria-label={t("mail.organize.rename", { name: f.name })}
                            onClick={() => {
                              setEditing(f.id);
                              setEditName(f.name);
                            }}
                          >
                            <Pencil size={14} />
                          </button>
                          <button type="button" className="pf-icon-btn" aria-label={t("mail.organize.delete", { name: f.name })} onClick={() => void dispatch(deleteMailFolder({ id: f.id, mailbox_id: mailboxId }))}>
                            <Trash2 size={14} />
                          </button>
                        </span>
                      ) : null}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {rulesOutlookError ? <p className="gw-qr-warn">{t(rulesOutlookError)}</p> : null}
            {canEdit && folders.length ? (
              <div className="pf-form">
                {editingRule ? <p className="gw-mail-org__editing">{t("mail.organize.editingRule", { name: editingRule.name })}</p> : null}
                <label className="pf-field">
                  <span>{t("mail.organize.engine")}</span>
                  <select value={engine} disabled={Boolean(editingRule)} onChange={(e) => setEngine(e.target.value as MailRuleEngine)}>
                    <option value="outlook">{t("mail.organize.engineOutlook")}</option>
                    <option value="crm">{t("mail.organize.engineCrm")}</option>
                  </select>
                </label>
                <p className="pf-hint">{t(engine === "outlook" ? "mail.organize.engineOutlookHint" : "mail.organize.engineCrmHint")}</p>
                <label className="pf-field">
                  <span>{t("mail.organize.ruleName")}</span>
                  <input value={rule.name} maxLength={160} onChange={(e) => setRule({ ...rule, name: e.target.value })} />
                </label>
                <label className="pf-field">
                  <span>{t("mail.organize.fromContains")}</span>
                  <input value={rule.from} maxLength={255} spellCheck={false} onChange={(e) => setRule({ ...rule, from: e.target.value })} />
                </label>
                <label className="pf-field">
                  <span>{t("mail.organize.subjectContains")}</span>
                  <input value={rule.subject} maxLength={255} onChange={(e) => setRule({ ...rule, subject: e.target.value })} />
                </label>
                {engine === "crm" ? (
                  <label className="pf-field">
                    <span>{t("mail.organize.personKind")}</span>
                    <select value={rule.person_kind} onChange={(e) => setRule({ ...rule, person_kind: e.target.value, city_id: e.target.value === "city_contact" ? rule.city_id : null })}>
                      <option value="">{t("mail.organize.anyone")}</option>
                      {PERSON_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {t(`mail.organize.person_${k}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="pf-hint">{t("mail.organize.outlookNoCity")}</p>
                )}
                {engine === "crm" && rule.person_kind === "city_contact" ? (
                  <div className="pf-field">
                    <MultiSearchPicker
                      icon={MapPin}
                      label={t("mail.organize.city")}
                      items={cities.map((c) => ({ id: c.id, label: c.name }))}
                      selected={rule.city_id ? [rule.city_id] : []}
                      onToggle={(id) => setRule({ ...rule, city_id: rule.city_id === id ? null : id })}
                      placeholder={t("cities.search")}
                      empty={t("cities.none")}
                    />
                    <small className="pf-hint">{t("mail.organize.cityHint")}</small>
                  </div>
                ) : null}
                <label className="pf-field">
                  <span>{t("mail.organize.moveTo")}</span>
                  <select value={rule.folder_id} onChange={(e) => setRule({ ...rule, folder_id: e.target.value })}>
                    <option value="">{t("mail.organize.chooseFolder")}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {folderLabel(f)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="gw-qr-card__toggle">
                  <input type="checkbox" checked={rule.mark_read} onChange={(e) => setRule({ ...rule, mark_read: e.target.checked })} />
                  <span>{t("mail.organize.markRead")}</span>
                </label>
                <div className="pf-actions">
                  {editingRule ? (
                    <button type="button" className="pf-btn" onClick={resetRule}>
                      {t("pf.cancel")}
                    </button>
                  ) : null}
                  <BusyButton
                    tone="gold"
                    icon={editingRule ? Save : Plus}
                    label={t(editingRule ? "mail.organize.saveRule" : "mail.organize.addRule")}
                    busy={organizeBusy}
                    disabled={!rule.name.trim() || !rule.folder_id || !hasCondition}
                    onClick={() => void saveRule()}
                  />
                </div>
              </div>
            ) : null}
            {canEdit && !folders.length ? <p className="pf-hint">{t("mail.organize.needFolder")}</p> : null}
            {!rules.length ? <p className="pf-hint">{t("mail.organize.noRules")}</p> : null}
            <ul className="gw-mail-org__list">
              {rules.map((r) => (
                <li key={`${r.engine}-${r.id}`}>
                  <span className="gw-mail-org__main">
                    <strong>{r.name}</strong>
                    <small>
                      {t(r.engine === "outlook" ? "mail.organize.engineOutlook" : "mail.organize.engineCrm")}
                      {r.from ? ` · ${t("mail.organize.fromContains")}: ${r.from}` : ""}
                      {r.subject ? ` · ${t("mail.organize.subjectContains")}: ${r.subject}` : ""}
                      {r.person_kind ? ` · ${t(`mail.organize.person_${r.person_kind}`)}` : ""}
                      {r.city_name ? ` · ${r.city_name}` : ""}
                      {` · ${folderName(r.folder_id)}`}
                    </small>
                  </span>
                  {canEdit ? (
                    <span className="gw-mail-org__acts">
                      <input
                        type="checkbox"
                        checked={r.active}
                        aria-label={t("mail.organize.ruleOn", { name: r.name })}
                        onChange={async (e) => {
                          await dispatch(toggleMailRule({ engine: r.engine, id: r.id, mailbox_id: mailboxId, active: e.target.checked }));
                          void dispatch(fetchMailRules(mailboxId));
                        }}
                      />
                      <button type="button" className="pf-icon-btn" aria-label={t("mail.organize.edit", { name: r.name })} onClick={() => startEdit(r)}>
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="pf-icon-btn"
                        aria-label={t("mail.organize.delete", { name: r.name })}
                        onClick={async () => {
                          await dispatch(deleteMailRule({ engine: r.engine, id: r.id, mailbox_id: mailboxId }));
                          if (editingRule?.id === r.id) resetRule();
                          void dispatch(fetchMailRules(mailboxId));
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}
