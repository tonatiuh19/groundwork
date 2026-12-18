import { useEffect, useState } from "react";
import { Formik, Form } from "formik";
import * as Yup from "yup";
import { ChevronDown, Trash2, UserPlus } from "lucide-react";
import type { AdminStaff } from "@shared/api";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  clearAdminSaveError,
  createStaff,
  deleteStaff,
  fetchAdminStaff,
  updateStaff,
} from "@/store/slices/adminPortalSlice";
import DangerConfirmModal from "@/components/portal/DangerConfirmModal";
import {
  DataTable,
  type Column,
  ErrorNote,
  HeaderAction,
  InlineSelect,
  Modal,
  PageHeader,
  SelectField,
  SubmitButton,
  TextField,
  enumOptions,
  useRowBusy,
} from "@/components/portal/kit";
import {
  ConfirmStatusChangeModal,
  type PendingStatusChange,
} from "@/components/portal/ConfirmStatusChangeModal";
import { AdminPhoneNumbersPanel } from "@/components/admin/AdminPhoneNumbersPanel";
import { useFormatters } from "@/lib/format";
import { isDemotingAccountStatus } from "@/lib/accountStatus";

const ROLES = ["super_admin", "admin", "agent", "finance", "content", "city_pipeline"] as const;
const STATUSES = ["active", "inactive", "suspended"] as const;

export default function AdminStaff() {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const fmt = useFormatters();
  const { items, loading, error } = useAppSelector((s) => s.adminPortal.staff);
  const { saving, saveError } = useAppSelector((s) => s.adminPortal);
  const me = useAppSelector((s) => s.portalAuth.admin.user);
  const [open, setOpen] = useState(false);
  const rowBusy = useRowBusy();
  const [pendingDemote, setPendingDemote] = useState<PendingStatusChange | null>(
    null,
  );
  // Delete (never signed in, no history): typed full name in DangerConfirmModal.
  const [toDelete, setToDelete] = useState<AdminStaff | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Suspended / inactive staff live in a collapsed "Former staff" section so the team list stays current.
  const current = items.filter((s) => s.status === "active");
  const former = items.filter((s) => s.status !== "active");
  const fullName = (s: AdminStaff) => `${s.first_name} ${s.last_name}`.trim();

  const load = () => void dispatch(fetchAdminStaff());
  useEffect(() => {
    dispatch(clearAdminSaveError());
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const schema = Yup.object({
    first_name: Yup.string().trim().required(t("validation.firstNameRequired")),
    last_name: Yup.string().trim().required(t("validation.lastNameRequired")),
    email: Yup.string().trim().email(t("validation.emailInvalid")).required(t("validation.emailRequired")),
  });

  const applyPatch = (id: number, p: Record<string, string>) => {
    void rowBusy.run(
      id,
      "status",
      async () => {
        const r = await dispatch(updateStaff({ id, patch: p }));
        return updateStaff.fulfilled.match(r);
      },
      { onFlashEnd: load },
    );
  };

  const requestStatusChange = (
    id: number,
    from: string,
    to: string,
    name: string,
  ) => {
    if (isDemotingAccountStatus(from, to)) {
      setPendingDemote({ id, from, to, name });
      return;
    }
    applyPatch(id, { status: to });
  };

  const columns: Column<AdminStaff>[] = [
    {
      key: "name",
      headerKey: "pf.name",
      render: (s) => (
        <>
          <strong>{fullName(s)}</strong>
          {s.id === me?.id ? <span className="pf-badge pf-badge--muted">{t("admin.you")}</span> : null}
          <br />
          <span className="pf-muted">{s.email}</span>
        </>
      ),
    },
    {
      key: "role",
      headerKey: "admin.role",
      render: (s) => (
        <InlineSelect
          ariaLabel={t("admin.role")}
          value={s.role}
          disabled={rowBusy.isRowLocked(s.id)}
          options={enumOptions(t, "role", ROLES)}
          onChange={(v) => applyPatch(s.id, { role: v })}
        />
      ),
    },
    {
      key: "status",
      headerKey: "pf.status",
      render: (s) => (
        <InlineSelect
          ariaLabel={t("pf.status")}
          value={s.status}
          disabled={rowBusy.isRowLocked(s.id)}
          options={enumOptions(t, "accountStatus", STATUSES)}
          onChange={(v) => requestStatusChange(s.id, s.status, v, fullName(s))}
        />
      ),
    },
    { key: "login", headerKey: "admin.lastLogin", render: (s) => fmt.date(s.last_login_at) },
    {
      key: "actions",
      headerKey: "pf.actions",
      render: (s) =>
        s.can_delete && s.id !== me?.id ? (
          <button
            type="button"
            className="pf-icon-btn"
            aria-label={t("admin.deleteStaff", { name: fullName(s) })}
            title={t("admin.deleteStaff", { name: fullName(s) })}
            disabled={rowBusy.isRowLocked(s.id)}
            onClick={() => {
              setDeleteError(null);
              setToDelete(s);
            }}
          >
            <Trash2 size={15} aria-hidden />
          </button>
        ) : null,
    },
  ];

  return (
    <div className="portal-page">
      <PageHeader
        titleKey="portalNav.staff"
        leadKey="admin.staffLead"
        actions={
          <HeaderAction
            labelKey="admin.addStaff"
            icon={UserPlus}
            onClick={() => {
              dispatch(clearAdminSaveError());
              setOpen(true);
            }}
          />
        }
      />
      <ErrorNote error={error} />
      {!open ? <ErrorNote error={saveError} /> : null}
      <DataTable
        rows={current}
        loading={loading}
        rowKey={(s) => s.id}
        columns={columns}
      />
      {former.length ? (
        <details className="gw-staff-former">
          <summary>
            <ChevronDown size={16} aria-hidden className="gw-staff-former__chev" />
            <span>{t("admin.formerStaff", { count: former.length })}</span>
          </summary>
          <p className="pf-muted">{t("admin.formerStaffHint")}</p>
          <DataTable rows={former} loading={false} rowKey={(s) => s.id} columns={columns} />
        </details>
      ) : null}

      <AdminPhoneNumbersPanel className="gw-phone-panel mt-6" />

      <ConfirmStatusChangeModal
        pending={pendingDemote}
        busy={
          pendingDemote
            ? rowBusy.isBusy(pendingDemote.id, "status")
            : false
        }
        onCancel={() => {
          if (pendingDemote && rowBusy.isBusy(pendingDemote.id, "status")) {
            return;
          }
          setPendingDemote(null);
        }}
        onConfirm={() => {
          if (!pendingDemote) return;
          const { id, to } = pendingDemote;
          void rowBusy
            .run(
              id,
              "status",
              async () => {
                const r = await dispatch(updateStaff({ id, patch: { status: to } }));
                return updateStaff.fulfilled.match(r);
              },
              { onFlashEnd: load },
            )
            .then(() => setPendingDemote(null));
        }}
      />

      <DangerConfirmModal
        open={Boolean(toDelete)}
        titleKey="admin.deleteStaffTitle"
        confirmText={toDelete ? fullName(toDelete) : undefined}
        confirmLabel={t("admin.deleteStaffConfirm")}
        busy={deleting}
        error={deleteError}
        onCancel={() => setToDelete(null)}
        onConfirm={async (typed) => {
          if (!toDelete) return;
          setDeleting(true);
          setDeleteError(null);
          const r = await dispatch(deleteStaff({ id: toDelete.id, confirm_name: typed }));
          setDeleting(false);
          if (deleteStaff.fulfilled.match(r)) {
            setToDelete(null);
            load();
          } else setDeleteError((r.payload as string) || "errors.server");
        }}
      >
        <p>{toDelete ? t("admin.deleteStaffBody", { name: fullName(toDelete), email: toDelete.email }) : null}</p>
      </DangerConfirmModal>

      <Modal open={open} titleKey="admin.addStaff" onClose={() => setOpen(false)}>
        <Formik
          initialValues={{ first_name: "", last_name: "", email: "", role: "agent" }}
          validationSchema={schema}
          onSubmit={async (v) => {
            const r = await dispatch(
              createStaff({ ...v, preferred_language: i18n.language?.startsWith("es") ? "es" : "en" }),
            );
            if (createStaff.fulfilled.match(r)) {
              setOpen(false);
              load();
            }
          }}
        >
          <Form className="pf-form">
            <ErrorNote error={saveError} />
            <div className="pf-form-grid">
              <TextField name="first_name" labelKey="form.firstName" />
              <TextField name="last_name" labelKey="form.lastName" />
            </div>
            <TextField name="email" labelKey="form.email" type="email" />
            <SelectField name="role" labelKey="admin.role" options={enumOptions(t, "role", ROLES)} />
            <p className="pf-muted">{t("admin.roleHelp")}</p>
            <SubmitButton busy={saving} labelKey="pf.create" />
          </Form>
        </Formik>
      </Modal>
    </div>
  );
}
