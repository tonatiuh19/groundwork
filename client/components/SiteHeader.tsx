import { Link } from "react-router-dom";
import { Phone } from "lucide-react";
import { useTranslation } from "react-i18next";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useCompanyInfo } from "@/hooks/useCompanyInfo";

export default function SiteHeader() {
  const company = useCompanyInfo();
  const { t } = useTranslation();

  return (
    <header className="site-header">
      <Link className="brand" to="/" aria-label={t("brand.ariaHome")}>
        <img
          className="brand-logo"
          src="/logos/groundwork-logo.png"
          alt={t("brand.name")}
        />
      </Link>
      <nav className="desktop-nav" aria-label={t("nav.aria")}>
        <Link to="/about">{t("nav.about")}</Link>
        <Link to="/partners">{t("nav.partners")}</Link>
        <Link to="/events">{t("nav.events")}</Link>
        <Link to="/contact">{t("nav.contact")}</Link>
        <Link to="/client/login">{t("nav.clientPortal")}</Link>
      </nav>
      <div className="header-actions">
        <LanguageSwitcher />
        {company.phone ? (
          <a className="header-phone" href={`tel:${company.phone_tel}`} aria-label={company.phone}>
            <Phone size={15} strokeWidth={1.8} aria-hidden />
            <span className="header-phone-label">{company.phone}</span>
          </a>
        ) : null}
      </div>
      {/* Sibling of actions so it can wrap to a full row on narrow screens without clipping. */}
      <Link className="header-portal" to="/client/login">
        {t("nav.clientPortal")}
      </Link>
    </header>
  );
}
