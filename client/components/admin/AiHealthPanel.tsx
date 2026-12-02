import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { RefreshCw, Sparkles } from "lucide-react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchAiHealth } from "@/store/slices/aiWriteSlice";
import { useFormatters } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Settings → AI: whether the Anthropic key behind Improve with AI and the affiliate Help assistant works.
 * Checked once an hour (free models call); "Check now" after replacing the key in Vercel.
 */
export default function AiHealthPanel({ className }: { className?: string }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const dispatch = useAppDispatch();
  const { health, healthLoading } = useAppSelector((s) => s.aiWrite);
  useEffect(() => {
    void dispatch(fetchAiHealth(false));
  }, [dispatch]);
  const status = health?.status;
  return (
    <section className={cn("gw-ai-health", className)} id="ai-health">
      <div className="pf-section-head">
        <h2 className="pf-h2">
          <Sparkles size={17} aria-hidden /> {t("ai.healthTitle")}
        </h2>
        <button type="button" className="pf-btn pf-btn--sm" disabled={healthLoading} onClick={() => void dispatch(fetchAiHealth(true))}>
          <RefreshCw size={14} aria-hidden className={healthLoading ? "animate-spin" : undefined} /> {t("ai.healthCheck")}
        </button>
      </div>
      <p className="pf-hint">{t("ai.healthLead")}</p>
      {status ? (
        <p className={cn("gw-ai-health__status", `is-${status}`)} role="status">
          <span className="gw-ai-health__dot" aria-hidden />
          <strong>{t(`ai.health_${status}`)}</strong>
          {health?.checked_at ? <small className="pf-muted"> · {t("ai.healthChecked", { when: fmt.relative(health.checked_at) })}</small> : null}
        </p>
      ) : null}
      {status && status !== "ok" ? <p className="pf-hint">{t("ai.healthFix")}</p> : null}
    </section>
  );
}
