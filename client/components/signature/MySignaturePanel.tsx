import { useTranslation } from "react-i18next";
import { PenLine } from "lucide-react";
import SignatureBuilder from "@/components/signature/SignatureBuilder";

/** Profile → Email signature: my own designed signature (used on my mailbox). */
export default function MySignaturePanel() {
  const { t } = useTranslation();
  return (
    <section className="pf-section" id="email-signature">
      <div className="pf-section-head">
        <h2 className="pf-h2">
          <PenLine size={17} aria-hidden /> {t("signature.title")}
        </h2>
      </div>
      <p className="pf-hint">{t("signature.lead")}</p>
      <SignatureBuilder owner={{ owner: "me" }} />
    </section>
  );
}
