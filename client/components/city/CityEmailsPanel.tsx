import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mail, Paperclip } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCityEmails } from "@/store/slices/cityPartnerSlice";
import { EmptyState } from "@/components/portal/kit";
import { formatMailTime } from "@/components/mail/mailFormat";
import { cn } from "@/lib/cn";

/**
 * City Pipeline → Emails: threads with this city's contacts (a saved address, or anyone at the same .gov
 * domain) in the mailboxes I can open. Each one opens in Mail.
 */
export default function CityEmailsPanel({ cityId }: { cityId: number }) {
  const { t, i18n } = useTranslation();
  const dispatch = useAppDispatch();
  const data = useAppSelector((s) => (s.cityPartner.cityEmailsFor === cityId ? s.cityPartner.cityEmails : null));
  useEffect(() => {
    void dispatch(fetchCityEmails(cityId));
  }, [dispatch, cityId]);
  if (!data || (data.loading && !data.threads.length)) return <p className="pf-hint">{t("pf.loading")}</p>;
  return (
    <section className="gw-city-mail">
      <p className="pf-hint">{t("cityPartner.cityEmailsLead")}</p>
      {data.threads.length ? (
        <ul className="gw-city-mail__list">
          {data.threads.map((th) => {
            const who = th.participants[0]?.name || th.participants[0]?.email || t("mail.noRecipients");
            return (
              <li key={th.id}>
                <Link className={cn("gw-city-mail__item", th.unread_count > 0 && "is-unread")} to={`/admin/mail?folder=all&thread=${th.id}`}>
                  <Mail size={15} aria-hidden />
                  <span className="gw-city-mail__body">
                    <span className="gw-city-mail__row">
                      <strong>{who}</strong>
                      <time>{formatMailTime(th.last_message_at, i18n.language)}</time>
                    </span>
                    <span className="gw-city-mail__subject">
                      {th.subject || t("mail.noSubject")}
                      {th.has_attachments ? <Paperclip size={12} aria-label={t("mail.hasAttachments")} /> : null}
                    </span>
                    <span className="gw-city-mail__snippet">{th.snippet}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState messageKey={data.has_contacts ? "cityPartner.cityEmailsEmpty" : "cityPartner.cityEmailsNoContacts"} />
      )}
    </section>
  );
}
