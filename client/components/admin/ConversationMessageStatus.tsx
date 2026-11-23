import { useEffect, useRef } from "react";
import { AlertCircle, Check, CheckCheck, Clock, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";

type Stage = "sending" | "sent" | "delivered" | "failed" | "unknown";

/** Twilio provider_status (+ error) → a stage. Pure. */
export function messageStage(providerStatus?: string | null, errorMessage?: string | null): Stage {
  const status = String(providerStatus || "").toLowerCase();
  if (errorMessage || ["failed", "undelivered"].includes(status)) return "failed";
  if (["delivered", "read"].includes(status)) return "delivered";
  if (["sent", "receiving", "received"].includes(status)) return "sent";
  if (!status || ["queued", "accepted", "sending", "scheduled"].includes(status)) return "sending";
  return "unknown";
}

/**
 * Delivery ticks for outbound messages: a ticking clock while sending, ticks that pop in when it moves to
 * sent / delivered, a short shake when it fails. Only a change animates (never the history on load); reduced
 * motion gets no movement.
 */
export function ConversationMessageStatus({
  providerStatus,
  errorMessage,
  direction,
}: {
  providerStatus?: string | null;
  errorMessage?: string | null;
  direction: string;
}) {
  const { t } = useTranslation();
  const stage = messageStage(providerStatus, errorMessage);
  const prev = useRef<Stage | null>(null);
  const changed = prev.current !== null && prev.current !== stage;
  useEffect(() => {
    prev.current = stage;
  }, [stage]);
  if (direction !== "outbound") return null;

  const cls = cn("gw-msg-status", `gw-msg-status--${stage}`, changed && "is-changed");
  if (stage === "failed") {
    return (
      <span key={stage} className={cls} role="status" title={errorMessage || t("conversations.status.failed")}>
        <XCircle className="w-3.5 h-3.5" aria-hidden />
        {t("conversations.status.failed")}
      </span>
    );
  }
  const Icon = stage === "delivered" ? CheckCheck : stage === "sent" ? Check : stage === "sending" ? Clock : AlertCircle;
  const title =
    stage === "delivered" ? t("conversations.status.delivered") : stage === "sent" ? t("conversations.status.sent") : stage === "sending" ? t("conversations.status.queued") : String(providerStatus || "");
  return (
    <span key={stage} className={cls} title={title} aria-label={title}>
      <Icon className="w-3.5 h-3.5" aria-hidden />
    </span>
  );
}
