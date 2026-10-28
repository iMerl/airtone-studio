import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BadgeCheck, CheckCircle2, ChevronRight, Copy, ExternalLink, Fingerprint, Gift, Loader2, MessageCircle, RefreshCw, ShieldCheck, XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isPlaceholderMachineId, useLicense } from "@/contexts/LicenseContext";
import { useToast } from "@/components/ui/toast";
import { normalizeLicenseKey, type ClaimBenefitsResponseDto } from "@airtone/shared";
import { LICENSE_STATUS_LABEL_EN, LICENSE_STATUS_LABEL_ZH, LICENSE_WECHAT_GROUP_QR_URL } from "@/constants/license";

export function ActivationPage(): React.ReactElement {
  const { t } = useTranslation(["activation", "common"]);
  const { info, benefits, loading, refresh, activate, claimBenefits } = useLicense();
  const nav = useNavigate();
  const toast = useToast();

  const [keyText, setKeyText] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimData, setClaimData] = useState<ClaimBenefitsResponseDto | null>(null);
  const [showMessageTemplate, setShowMessageTemplate] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const machineId = info?.machine_id ?? "000000000000000000000000";
  const machineDisplay = info?.machine_id_display ?? "0000-0000-0000-0000-0000-0000";

  const status = info?.status ?? "free";
  const activated = status === "activated";
  const creditsAmount = benefits?.credits_amount ?? 50;
  const creditsClaimed = !!benefits?.claimed;

  const normalizedKey = useMemo(() => normalizeLicenseKey(keyText), [keyText]);
  const keyIncomplete = normalizedKey.length < 132;
  const fullKey = normalizedKey;

  useEffect(() => {
    if (activated) setKeyText("");
  }, [activated]);

  function onKeyChange(raw: string) {
    setKeyText(raw);
    setLastError(null);
  }

  async function copyText(text: string, successTitle: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success({ title: successTitle, description: t("common:desc.copied_desc") });
    } catch {
      toast.warn({ title: t("common:toast.error.copy_failed"), description: t("common:toast.warn.copy_fallback") });
    }
  }

  async function copyMachineId() {
    if (isPlaceholderMachineId(machineDisplay)) {
      toast.warn({ title: t("common:toast.warn.machine_id_not_ready"), description: t("common:toast.warn.machine_id_not_ready_desc") });
      return;
    }
    await copyText(machineDisplay, t("common:toast.success.copied"));
  }

  async function copyActivationMessage() {
    if (isPlaceholderMachineId(machineDisplay)) {
      toast.warn({ title: t("common:toast.warn.machine_id_not_ready"), description: t("common:toast.warn.machine_id_not_ready_desc") });
      return;
    }
    const message = t("activation:step2.message_template", { machine: machineDisplay });
    await copyText(message, t("common:toast.success.copied"));
  }

  async function submit() {
    if (busy || keyIncomplete || activated) return;
    setBusy(true);
    setLastError(null);
    const res = await activate(fullKey);
    setBusy(false);
    if (res.ok) {
      toast.success({ title: t("common:toast.success.activated"), description: t("activation:benefits.unlocked_desc") });
    } else {
      const reason = res.error ?? "UNKNOWN";
      const msg = (() => {
        switch (reason) {
          case "SIGNATURE_INVALID": return t("activation:step3.error_signature_invalid");
          case "MACHINE_MISMATCH": return t("activation:step3.error_machine_mismatch");
          case "KEY_PREFIX_MISMATCH":
          case "KEY_WRAP_BYTE":
          case "KEY_TOO_SHORT":
          case "KEY_BAD_LENGTH": return t("activation:step3.error_format");
          case "PAYLOAD_INVALID": return t("activation:step3.error_payload");
          case "LICENSE_INVALID":
          case "INVALID_PAYLOAD": return t("activation:step3.error_request");
          default: return t("activation:step3.error_unknown", { reason });
        }
      })();
      setLastError(msg);
      toast.error({ title: t("common:toast.error.activation_failed"), description: msg });
    }
  }

  async function claimCredits() {
    if (!activated || claimBusy) return;
    setClaimBusy(true);
    setClaimError(null);
    const res = await claimBenefits();
    setClaimBusy(false);
    if (res.ok && res.data) {
      setClaimData(res.data);
      toast.success({ title: t("activation:benefits.claim_success"), description: t("activation:benefits.claim_success_desc", { amount: creditsAmount }) });
    } else {
      setClaimError(res.error ?? "CLAIM_FAILED");
    }
  }

  async function copyCredential() {
    if (!claimData) return;
    const text = [
      t("activation:benefits.credential_title"),
      `${t("activation:step1.label_machine_id")}: ${claimData.machine_id_display}`,
      `${t("activation:benefits.credential_key_label")}: ${claimData.license_key}`,
    ].join("\n");
    await copyText(text, t("common:toast.success.copied"));
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className={cn("chip", activated ? "chip-success" : "chip-accent")}>{LICENSE_STATUS_LABEL_EN[status]}</span>
            <span className="chip">{LICENSE_STATUS_LABEL_ZH[status]}</span>
            {activated ? <span className="chip">{t("activation:status.activated_chip")}</span> : <span className="chip">{t("activation:status.free_chip")}</span>}
            {activated && info?.license_key_tail ? <span className="chip">{t("common:format.license_tail", { tail: info.license_key_tail })}</span> : null}
          </div>
          <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {t("activation:page_title.zh")}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("activation:subtitle")}
          </p>
        </div>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <section className="panel p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
              <Fingerprint size={16} />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:step1.en")}</div>
              <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:step1.zh")}</div>
            </div>
          </div>

          <div className="rounded-md border px-4 py-4 font-mono text-sm tracking-wide" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-mono uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:step1.label_machine_id")}</div>
              <div className="flex gap-1 items-center">
                <span className="chip">{activated ? t("common:status.bound") : t("common:status.not_activated")}</span>
                <span className="chip chip-accent">{info && !isPlaceholderMachineId(machineDisplay) ? `${machineId.slice(0, 6)}…${machineId.slice(-4)}` : t("common:status.loading")}</span>
              </div>
            </div>
            <div className="mt-3 text-lg font-semibold tracking-[0.18em] user-select-text" style={{ color: isPlaceholderMachineId(machineDisplay) ? "var(--fg-muted)" : "var(--fg-primary)" }}>
              {loading && !info ? (
                <span className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--fg-muted)" }}><Loader2 size={14} className="animate-spin" /> {t("activation:step1.placeholder_reading")}</span>
              ) : isPlaceholderMachineId(machineDisplay) ? (
                <span className="inline-flex items-center gap-2 text-sm font-normal" style={{ color: "var(--accent)" }}>
                  <RefreshCw size={14} className="animate-pulse" /> {t("activation:step1.placeholder_loading")}
                </span>
              ) : machineDisplay}
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={copyMachineId}
                disabled={isPlaceholderMachineId(machineDisplay)}
                className={cn("btn btn-secondary flex-1 inline-flex items-center justify-center gap-2", isPlaceholderMachineId(machineDisplay) && "opacity-50 cursor-not-allowed")}
              >
                <Copy size={14} /> {isPlaceholderMachineId(machineDisplay) ? t("common:btn.copy_machine_id_loading") : t("common:btn.copy_machine_id")}
              </button>
              {isPlaceholderMachineId(machineDisplay) && (
                <button
                  type="button"
                  onClick={() => { void refresh().then(r => { toast.info({ title: r && !isPlaceholderMachineId(r.machine_id_display) ? t("common:toast.success.machine_id_refreshed") : t("common:toast.error.refresh_failed") }); }); }}
                  className="btn btn-secondary inline-flex items-center justify-center gap-2"
                  style={{ borderColor: "var(--border-accent)", color: "var(--accent)" }}
                >
                  <RefreshCw size={14} /> {t("common:btn.refresh")}
                </button>
              )}
            </div>
          </div>

          <div className="rounded-md border p-4" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)" }}>
            <div className="flex items-start gap-3">
              <ShieldCheck size={18} style={{ color: "var(--accent)" }} />
              <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
                {t("activation:step1.security_desc")}
              </div>
            </div>
          </div>
        </section>

        <section className="panel p-6 space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)", color: "var(--fg-secondary)" }}>
              <MessageCircle size={16} />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:step2.en")}</div>
              <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:step2.zh")}</div>
            </div>
          </div>

          <div className="rounded-md border p-5 text-center" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div className="aspect-square mx-auto mb-3 flex items-center justify-center rounded-md border" style={{ borderColor: "var(--border-primary)", maxWidth: 220, backgroundColor: "#fff", color: "#111" }}>
              <img
                src={LICENSE_WECHAT_GROUP_QR_URL}
                alt={t("activation:step2.group_name")}
                className="h-full w-full object-contain rounded-md"
                onError={(e) => {
                  const tgt = e.currentTarget;
                  tgt.style.display = "none";
                  const parent = tgt.parentElement;
                  if (parent && !parent.querySelector("div.placeholder")) {
                    const ph = document.createElement("div");
                    ph.className = "placeholder flex flex-col items-center gap-2 py-6 px-4 text-[13px]";
                    ph.innerHTML = `
                      <div class="font-mono text-xs uppercase tracking-widest opacity-60">${t("activation:step2.qr_placeholder.title")}</div>
                      <div>${t("activation:step2.qr_placeholder.line1")}</div>
                      <div class="text-[11px] opacity-70">${t("activation:step2.qr_placeholder.line2")}</div>
                      <div class="mt-1 opacity-60 text-[11px]">${t("activation:step2.qr_placeholder.line3")}</div>`;
                    parent.appendChild(ph);
                  }
                }}
              />
            </div>
            <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:step2.group_name")}</div>
            <div className="mt-1 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              {t("activation:step2.group_desc")}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="chip"><BadgeCheck size={12} style={{ color: "var(--accent)" }} /> {t("activation:step2.chip_issue")}</span>
              <span className="chip"><Gift size={12} /> {t("activation:step2.chip_credit")}</span>
              <span className="chip"><Fingerprint size={12} /> {t("activation:step2.chip_bound")}</span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div>
              <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:step2.message_label")}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest mt-0.5" style={{ color: "var(--fg-muted)" }}>APPLY TEMPLATE · {t("common:status.optional")}</div>
            </div>
            <button role="switch" aria-checked={showMessageTemplate} onClick={() => setShowMessageTemplate(!showMessageTemplate)}
              className={["relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors", showMessageTemplate ? "bg-[var(--accent)]" : "bg-[var(--bg-elevated)]"].join(" ")}>
              <span className={["pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform", showMessageTemplate ? "translate-x-5" : "translate-x-0"].join(" ")} />
            </button>
          </div>

          {showMessageTemplate && (
            <div className="rounded-md border p-3" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)" }}>
              <div className="font-mono text-xs leading-relaxed break-all user-select-text" style={{ color: "var(--fg-primary)" }}>{t("activation:step2.message_template", { machine: machineDisplay })}</div>
              <button
                type="button"
                onClick={copyActivationMessage}
                disabled={isPlaceholderMachineId(machineDisplay)}
                className={cn("btn btn-secondary mt-3 inline-flex items-center justify-center gap-2", isPlaceholderMachineId(machineDisplay) && "opacity-50 cursor-not-allowed")}
              >
                <Copy size={14} /> {t("activation:step2.message_copy")}
              </button>
            </div>
          )}
        </section>
      </section>

      <section className="panel p-6 space-y-4" style={{ borderColor: activated ? "rgba(34,197,94,0.45)" : "var(--border-accent)" }}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border" style={{ borderColor: activated ? "rgba(34,197,94,0.55)" : "var(--border-accent)", backgroundColor: activated ? "rgba(34,197,94,0.08)" : "var(--accent-weak)", color: activated ? "#16a34a" : "var(--accent)" }}>
              <Gift size={18} />
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:benefits.en")}</div>
              <div className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:benefits.title", { amount: creditsAmount })}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-3xl font-semibold tracking-tight" style={{ color: activated ? "#16a34a" : "var(--accent)" }}>{creditsAmount}</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:benefits.unit")}</span>
          </div>
        </div>

        <p className="text-sm leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
          {t("activation:benefits.desc")}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          {!activated ? (
            <button type="button" disabled className="btn btn-secondary inline-flex items-center gap-2 opacity-60 cursor-not-allowed">
              <Gift size={14} /> {t("activation:benefits.locked")}
            </button>
          ) : creditsClaimed && !claimData ? (
            <button type="button" onClick={claimCredits} disabled={claimBusy} className="btn btn-secondary inline-flex items-center gap-2">
              {claimBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} style={{ color: "#16a34a" }} />}
              {t("activation:benefits.view_credential")}
            </button>
          ) : (
            <button type="button" onClick={claimCredits} disabled={claimBusy} className="btn btn-primary inline-flex items-center gap-2">
              {claimBusy ? <Loader2 size={14} className="animate-spin" /> : <Gift size={14} />}
              {creditsClaimed ? t("activation:benefits.view_credential") : t("activation:benefits.claim", { amount: creditsAmount })}
            </button>
          )}
          {creditsClaimed ? <span className="chip chip-success">{t("activation:benefits.claimed")}</span> : null}
          {benefits?.claimed_at ? (
            <span className="text-xs" style={{ color: "var(--fg-muted)" }}>{t("activation:benefits.claimed_at", { date: new Date(benefits.claimed_at * 1000).toLocaleString() })}</span>
          ) : null}
          {claimError ? <span className="text-xs" style={{ color: "#ef4444" }}>{t("activation:benefits.error", { reason: claimError })}</span> : null}
        </div>

        {claimData ? (
          <div className="rounded-md border p-4 space-y-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div>
              <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:benefits.credential_title")}</div>
              <div className="mt-1 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>{t("activation:benefits.credential_desc")}</div>
            </div>
            <div className="space-y-1 font-mono text-xs break-all user-select-text" style={{ color: "var(--fg-secondary)" }}>
              <div>{t("activation:step1.label_machine_id")}: <span style={{ color: "var(--fg-primary)" }}>{claimData.machine_id_display}</span></div>
              <div>{t("activation:benefits.credential_key_label")}: <span style={{ color: "var(--fg-primary)" }}>{claimData.license_key}</span></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={copyCredential} className="btn btn-secondary inline-flex items-center gap-2">
                <Copy size={14} /> {t("activation:benefits.copy")}
              </button>
              <button type="button" onClick={() => window.open(claimData.redeem_url, "_blank", "noopener,noreferrer")} className="btn btn-primary inline-flex items-center gap-2">
                <ExternalLink size={14} /> {t("activation:benefits.open")}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="panel p-6 space-y-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border" style={{ borderColor: activated ? "var(--success)" : "var(--border-accent)", backgroundColor: activated ? "rgba(34,197,94,0.1)" : "var(--accent-weak)", color: activated ? "var(--success)" : "var(--accent)" }}>
            {activated ? <CheckCircle2 size={16} /> : <ChevronRight size={16} />}
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t("activation:step3.en")}</div>
            <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{t("activation:step3.zh")}</div>
          </div>
        </div>

        <div>
          <textarea
            ref={inputRef}
            rows={4}
            spellCheck={false}
            autoCorrect="off"
            autoComplete="off"
            disabled={activated || busy}
            value={keyText}
            onChange={(e) => onKeyChange(e.target.value)}
            onPaste={(e) => {
              const txt = (e.clipboardData.getData("text") ?? "").trim();
              if (txt.length) {
                e.preventDefault();
                setKeyText(txt);
                setLastError(null);
              }
            }}
            placeholder={t("activation:step3.placeholder")}
            className={cn(
              "w-full resize-y rounded-md border px-4 py-3 font-mono text-[13px] tracking-[0.12em] outline-none transition",
              "bg-[var(--bg-panel-alt)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] disabled:opacity-60",
              activated ? "border-[var(--success)]" : "border-[var(--border-primary)]",
            )}
            style={{ color: "var(--fg-primary)", whiteSpace: "pre-wrap", wordBreak: "break-all" }}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--fg-muted)" }}>
            <span>{t("common:format.key_length", { current: normalizedKey.length })}</span>
            {keyIncomplete ? <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--fg-muted)" }} /> {t("common:format.key_incomplete")}</span> : <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--accent)" }} /> {t("common:format.key_ready")}</span>}
          </div>
        </div>

        {lastError ? (
          <div className="rounded-md border px-4 py-3 flex items-start gap-3" style={{ borderColor: "rgba(239,68,68,0.4)", backgroundColor: "rgba(239,68,68,0.08)" }}>
            <XCircle size={18} style={{ color: "#ef4444" }} />
            <div className="text-sm leading-relaxed" style={{ color: "#ef4444" }}>{lastError}</div>
          </div>
        ) : null}

        {activated ? (
          <div className="rounded-md border px-4 py-3 flex items-start gap-3" style={{ borderColor: "rgba(34,197,94,0.4)", backgroundColor: "rgba(34,197,94,0.08)" }}>
            <CheckCircle2 size={18} style={{ color: "#22c55e" }} />
            <div className="text-sm leading-relaxed" style={{ color: "#16a34a" }}>
              {t("activation:step3.activated_title")}<span className="font-mono">{info?.license_key_tail ?? "------"}</span>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={submit}
            disabled={keyIncomplete || busy || activated}
            className={cn("btn btn-primary inline-flex items-center gap-2", (keyIncomplete || busy || activated) && "pointer-events-none opacity-60")}
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : activated ? <CheckCircle2 size={14} /> : <BadgeCheck size={14} />}
            {activated ? t("common:btn.activated_back") : busy ? t("common:btn.activate_busy") : t("activation:step3.submit")}
          </button>
          <button type="button" onClick={() => { void refresh(); toast.info({ title: t("common:toast.success.license_refreshed") }); }} className="btn btn-ghost inline-flex items-center gap-2">
            <RefreshCw size={14} /> {t("common:btn.refresh_status")}
          </button>
          <button type="button" onClick={() => nav("/dashboard", { replace: true })} className="btn btn-ghost inline-flex items-center gap-2 ml-auto">
            {t("common:btn.goto_dashboard")}
          </button>
          <button type="button" onClick={() => { void nav("/distribution/release"); }} className="btn btn-ghost inline-flex items-center gap-2">
            {t("common:btn.goto_distribution_dsp")}
          </button>
        </div>

        <div className="text-[11px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
          {t("activation:step3.tip_footer")}
        </div>
      </section>
    </div>
  );
}
