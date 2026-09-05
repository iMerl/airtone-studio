import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck, CheckCircle2, ChevronRight, Copy, FileText, Fingerprint, Loader2, MessageCircle, RefreshCw, ShieldCheck, XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isPlaceholderMachineId, useLicense } from "@/contexts/LicenseContext";
import { useToast } from "@/components/ui/toast";
import { normalizeLicenseKey } from "@airtone/shared";
import { ACTIVATION_ROUTE, LICENSE_STATUS_LABEL_ZH, LICENSE_STATUS_LABEL_EN, LICENSE_WECHAT_GROUP_QR_URL, WEB_LICENSE_TRIAL_DAYS } from "@/constants/license";

export function ActivationPage(): React.ReactElement {
  const { info, loading, refresh, activate } = useLicense();
  const nav = useNavigate();
  const toast = useToast();

  const [keyText, setKeyText] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const machineId = info?.machine_id ?? "000000000000000000000000";
  const machineDisplay = info?.machine_id_display ?? "0000-0000-0000-0000-0000-0000";

  const status = info?.status ?? "trial";
  const daysLeft = info?.trial_days_left ?? WEB_LICENSE_TRIAL_DAYS;
  const activated = status === "activated";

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

  async function copyMachineId() {
    if (isPlaceholderMachineId(machineDisplay)) {
      toast.warn({ title: "真实机器码还未加载", description: "请点击刷新按钮重试，或确认授权服务正常启动后再来申请激活码。" });
      return;
    }
    try {
      await navigator.clipboard.writeText(machineDisplay);
      toast.success({ title: "机器码已复制", description: "可直接粘贴至官方微信社群领取免费激活码。" });
    } catch {
      toast.warn({ title: "复制失败", description: "请手动选中机器码文本后按 ⌘C / Ctrl+C 复制。" });
    }
  }

  async function submit() {
    if (busy || keyIncomplete || activated) return;
    setBusy(true);
    setLastError(null);
    const res = await activate(fullKey);
    setBusy(false);
    if (res.ok) {
      toast.success({ title: "激活成功 · 永久免费版", description: "感谢加入 AirTone Studio 官方社群，祝您创作愉快 🎧" });
      setTimeout(() => nav("/dashboard", { replace: true }), 700);
    } else {
      const reason = res.error ?? "UNKNOWN";
      const msg = (() => {
        switch (reason) {
          case "SIGNATURE_INVALID": return "激活码签名校验失败，请确认激活码完整且与同事发放的完全一致。";
          case "MACHINE_MISMATCH": return "激活码与本机机器码不匹配。请将机器码重新发至官方社群重新申请。";
          case "KEY_PREFIX_MISMATCH":
          case "KEY_WRAP_BYTE":
          case "KEY_TOO_SHORT":
          case "KEY_BAD_LENGTH": return "激活码格式不正确。请检查是否粘贴完整、或是否遗漏分段。";
          case "PAYLOAD_INVALID": return "激活码内容解析失败，版本不匹配或内容被篡改。";
          case "LICENSE_INVALID":
          case "INVALID_PAYLOAD": return "请求参数非法。";
          default: return `激活失败（${reason}）。请检查输入或联系官方社群。`;
        }
      })();
      setLastError(msg);
      toast.error({ title: "激活失败", description: msg });
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className={cn("chip", activated ? "chip-success" : "chip-accent")}>{LICENSE_STATUS_LABEL_EN[status]}</span>
            <span className="chip">{LICENSE_STATUS_LABEL_ZH[status]}</span>
            {!activated && <span className="chip">免费试用 {daysLeft}/{WEB_LICENSE_TRIAL_DAYS} 天</span>}
            {activated && <span className="chip">永久免费版 · 无时间限制</span>}
          </div>
          <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            激活 AirTone Studio · <span style={{ color: "var(--accent)" }}>永久免费版</span>
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            AirTone Studio 单机版提供 14 天免费试用。加入官方微信社群，提供您的「机器码」后，由同事发放永久免费激活码，激活后即可长期使用全部功能。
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
              <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>STEP 1 · MACHINE ID</div>
              <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>复制您的机器码</div>
            </div>
          </div>

          <div className="rounded-md border px-4 py-4 font-mono text-sm tracking-wide" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div className="flex items-center justify-between">
              <div className="text-[10px] font-mono uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>MACHINE ID · 24 位大写 HEX</div>
              <div className="flex gap-1 items-center">
                <span className="chip">{activated ? "已绑定" : "未激活"}</span>
                <span className="chip chip-accent">{info && !isPlaceholderMachineId(machineDisplay) ? `${machineId.slice(0, 6)}…${machineId.slice(-4)}` : "等待加载"}</span>
              </div>
            </div>
            <div className="mt-3 text-lg font-semibold tracking-[0.18em] user-select-text" style={{ color: isPlaceholderMachineId(machineDisplay) ? "var(--fg-muted)" : "var(--fg-primary)" }}>
              {loading && !info ? (
                <span className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--fg-muted)" }}><Loader2 size={14} className="animate-spin" /> 正在读取机器码…</span>
              ) : isPlaceholderMachineId(machineDisplay) ? (
                <span className="inline-flex items-center gap-2 text-sm font-normal" style={{ color: "var(--accent)" }}>
                  <RefreshCw size={14} className="animate-pulse" /> 真实机器码加载中…点击右侧刷新按钮重试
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
                <Copy size={14} /> {isPlaceholderMachineId(machineDisplay) ? "真实机器码加载后即可复制" : "一键复制机器码"}
              </button>
              {isPlaceholderMachineId(machineDisplay) && (
                <button
                  type="button"
                  onClick={() => { void refresh().then(r => { toast.info({ title: r && !isPlaceholderMachineId(r.machine_id_display) ? "机器码已刷新" : "刷新失败，请检查服务是否启动" }); }); }}
                  className="btn btn-secondary inline-flex items-center justify-center gap-2"
                  style={{ borderColor: "var(--border-accent)", color: "var(--accent)" }}
                >
                  <RefreshCw size={14} /> 刷新
                </button>
              )}
            </div>
          </div>

          <div className="rounded-md border p-4" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)" }}>
            <div className="flex items-start gap-3">
              <ShieldCheck size={18} style={{ color: "var(--accent)" }} />
              <div className="text-xs leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
                机器码由本机硬件与系统信息单向哈希后生成，不包含个人隐私数据。同一台机器稳定；更换主要硬件或系统重装后需要重新申请。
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
              <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>STEP 2 · JOIN GROUP</div>
              <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>加入官方微信社群</div>
            </div>
          </div>

          <div className="rounded-md border p-5 text-center" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-panel-alt)" }}>
            <div className="aspect-square mx-auto mb-3 flex items-center justify-center rounded-md border" style={{ borderColor: "var(--border-primary)", maxWidth: 220, backgroundColor: "#fff", color: "#111" }}>
              <img
                src={LICENSE_WECHAT_GROUP_QR_URL}
                alt="AirTone Studio 官方微信社群二维码"
                className="h-full w-full object-contain rounded-md"
                onError={(e) => {
                  const tgt = e.currentTarget;
                  tgt.style.display = "none";
                  const parent = tgt.parentElement;
                  if (parent && !parent.querySelector("div.placeholder")) {
                    const ph = document.createElement("div");
                    ph.className = "placeholder flex flex-col items-center gap-2 py-6 px-4 text-[13px]";
                    ph.innerHTML = `
                      <div class="font-mono text-xs uppercase tracking-widest opacity-60">WECHAT QR PLACEHOLDER</div>
                      <div>群二维码占位</div>
                      <div class="text-[11px] opacity-70">请联系 Melosian 运营提供真实二维码图片</div>
                      <div class="mt-1 opacity-60 text-[11px]">替换：apps/web/public/assets/wechat-group-qr.png</div>`;
                    parent.appendChild(ph);
                  }
                }}
              />
            </div>
            <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>AirTone Studio · 官方创作者社群</div>
            <div className="mt-1 text-xs leading-relaxed" style={{ color: "var(--fg-muted)" }}>
              加群后，把【机器码】粘贴到群内即可。同事会在工作时间内发放永久免费激活码。
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="chip"><BadgeCheck size={12} style={{ color: "var(--accent)" }} /> 永久免费</span>
              <span className="chip"><FileText size={12} /> EULA 已同意</span>
              <span className="chip"><Fingerprint size={12} /> 机器码绑定</span>
            </div>
          </div>
        </section>
      </section>

      <section className="panel p-6 space-y-5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border" style={{ borderColor: activated ? "var(--success)" : "var(--border-accent)", backgroundColor: activated ? "rgba(34,197,94,0.1)" : "var(--accent-weak)", color: activated ? "var(--success)" : "var(--accent)" }}>
            {activated ? <CheckCircle2 size={16} /> : <ChevronRight size={16} />}
          </div>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>STEP 3 · ACTIVATE KEY</div>
            <div className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>
              输入激活码（ATS 前缀 + 128 字符 · 支持整体粘贴）
            </div>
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
            placeholder={"将同事发放的激活码粘贴到这里即可，ATS...  分段的连字符会自动忽略\n\n例如：\nATSK-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX-XXXXXXX..."}
            className={cn(
              "w-full resize-y rounded-md border px-4 py-3 font-mono text-[13px] tracking-[0.12em] outline-none transition",
              "bg-[var(--bg-panel-alt)] focus:border-[var(--accent)] focus:ring-1 focus:ring-[var(--accent)] disabled:opacity-60",
              activated ? "border-[var(--success)]" : "border-[var(--border-primary)]",
            )}
            style={{ color: "var(--fg-primary)", whiteSpace: "pre-wrap", wordBreak: "break-all" }}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--fg-muted)" }}>
            <span>已输入字符（去重/去符号）：<span className="font-mono" style={{ color: keyIncomplete ? "var(--fg-secondary)" : "var(--accent)" }}>{normalizedKey.length}</span> / 132（ATSK + 128）</span>
            {keyIncomplete ? <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--fg-muted)" }} /> 完整粘贴后即可激活</span> : <span className="inline-flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "var(--accent)" }} /> 长度满足，可以点击【立即激活】</span>}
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
              本机已激活，授权：永久免费版。激活码尾号：<span className="font-mono">{info?.license_key_tail ?? "------"}</span>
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
            {activated ? "已激活 · 返回总览" : busy ? "正在校验激活码…" : "立即激活"}
          </button>
          <button type="button" onClick={() => { void refresh(); toast.info({ title: "授权状态已刷新" }); }} className="btn btn-ghost inline-flex items-center gap-2">
            <RefreshCw size={14} /> 刷新状态
          </button>
          <button type="button" onClick={() => nav("/dashboard", { replace: true })} className="btn btn-ghost inline-flex items-center gap-2 ml-auto">
            先不激活，继续试用 →
          </button>
          <button type="button" onClick={() => { void nav("/distribution/release"); }} className="btn btn-ghost inline-flex items-center gap-2">
            查看我们的合作发行 DSP →
          </button>
        </div>

        <div className="text-[11px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
          提示：激活码仅与本机机器码绑定，换机/换硬件/重装系统需要重新申请。您可随时在【偏好设置 → 关于 → 授权信息】处重新进入本页或解绑本机授权。
        </div>
      </section>
    </div>
  );
}
