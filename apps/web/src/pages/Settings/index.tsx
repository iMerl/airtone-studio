import React from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useToast } from "@/components/ui/toast";
import { FACTORY_SETTINGS } from "@airtone/shared";
import { SliderWithNumber } from "@/components/common/SliderWithNumber";
import { useEula } from "@/hooks/useEula";
import { EulaModal } from "@/components/common/EulaModal";
import { isPlaceholderMachineId, useLicense } from "@/contexts/LicenseContext";
import { useNavigate } from "react-router-dom";
import { ACTIVATION_ROUTE, WEB_LICENSE_TRIAL_DAYS, LICENSE_STATUS_LABEL_EN, LICENSE_STATUS_LABEL_ZH } from "@/constants/license";
import { Copy, KeyRound, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "dirs",   label_zh: "目录" },
  { key: "engine", label_zh: "引擎" },
  { key: "ui",     label_zh: "外观" },
  { key: "notify", label_zh: "通知" },
  { key: "data",   label_zh: "数据" },
  { key: "about",  label_zh: "关于" },
] as const;
type TabKey = typeof TABS[number]["key"];

export function SettingsPage(): React.ReactElement {
  const [tab, setTab] = React.useState<TabKey>("dirs");
  const { settings, loading, patch, reset } = useSettings();
  const { theme, accent, setTheme, setAccent, scale, setScale } = useTheme();
  const { apiKey, setApiKey } = useApiKey();
  const toast = useToast();
  const { version, acceptance, accepted, revoke, reset: resetEula } = useEula();
  const [showEula, setShowEula] = React.useState(false);
  const { info: license, revoke: revokeLicense, refresh: refreshLicense } = useLicense();
  const nav = useNavigate();

  if (loading || !settings) return <div className="mx-auto max-w-5xl px-6 py-10 text-sm" style={{ color: "var(--fg-muted)" }}>加载中...</div>;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      <header className="flex flex-col gap-1">
        <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>SETTINGS · 偏好设置</span>
        <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>工作站设置</h1>
        <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>所有变更即时保存，单用户模式下不需要登录。</p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <nav className="lg:col-span-3 panel p-2 h-max">
          {TABS.map(t => (
            <button key={t.key} onClick={() => setTab(t.key)}
              className={["flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors",
                tab === t.key ? "text-[var(--fg-primary)] bg-[var(--accent-weak)] border-l-2 border-[var(--accent)]" : "text-[var(--fg-secondary)]"].join(" ")}>
              <span className="label-mono">{t.key}</span>
              <span className="ml-auto">{t.label_zh}</span>
            </button>
          ))}
        </nav>

        <section className="lg:col-span-9 panel p-6 space-y-6">
          {tab === "dirs" && (
            <Group title_en="DIRECTORIES" title_zh="目录配置">
              <div className="rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                <div className="label-mono">WORKSPACE ROOT · 工作区根（只读）</div>
                <div className="text-xs mt-0.5" style={{ color: "var(--fg-muted)" }}>由启动目录决定，或通过环境变量 AIRTONE_WORKSPACE_ROOT 覆盖；下方各目录默认基于此。</div>
                <div className="mt-2 font-mono text-xs break-all" style={{ color: "var(--fg-primary)" }}>{settings.workspace_root || "—"}</div>
              </div>
              <TextRow label_en="DATA DIR" label_zh="数据存储目录" value={settings.data_dir} onChange={v => patch({ data_dir: v })} />
              <TextRow label_en="UPLOAD DIR" label_zh="上传临时目录" value={settings.upload_dir} onChange={v => patch({ upload_dir: v })} />
              <TextRow label_en="PROJECT ROOT" label_zh="工程根目录" value={settings.project_root} onChange={v => patch({ project_root: v })} />
              <TextRow label_en="DEFAULT EXPORT" label_zh="默认导出目录" value={settings.default_export_dir} onChange={v => patch({ default_export_dir: v })} />
              <TextRow label_en="BACKUP DIR" label_zh="备份目录" value={settings.backup_dir} onChange={v => patch({ backup_dir: v })} />
            </Group>
          )}

          {tab === "engine" && (
            <Group title_en="DSP ENGINE" title_zh="DSP 引擎配置">
              <SelectRow label_en="ENGINE" label_zh="默认引擎" value={settings.dsp_engine} options={["ffmpeg", "native"]} onChange={v => patch({ dsp_engine: v as any })} hint={settings.dsp_engine === "native" ? "P1 阶段可用，当前会自动回退 ffmpeg" : "P0 默认 · 100% 稳定兜底"} />
              <SliderWithNumber label_en="FFMPEG CONCURRENCY" label_zh="最大并发任务" value={settings.ffmpeg_concurrency} min={1} max={16} step={1} onCommit={v => patch({ ffmpeg_concurrency: v })} unit="条" />
              <SliderWithNumber label_en="LOUDNORM PASS 2 WINDOW" label_zh="Loudnorm 二阶段滑窗数" value={settings.loudnorm_pass_2_windows} min={1} max={15} step={1} onCommit={v => patch({ loudnorm_pass_2_windows: v })} />
              <SliderWithNumber label_en="DE-ESSER FREQ" label_zh="齿音消除中心频率" value={settings.deesser_freq_hz} min={2000} max={20000} step={100} onCommit={v => patch({ deesser_freq_hz: v })} unit="Hz" />
              <div className="mt-2 rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                <div className="flex items-center justify-between mb-1">
                  <div>
                    <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>内网 API Key 保护（可选）</div>
                    <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>留空 = 单机零登录免校验 · 设置后所有 HTTP/WS 请求必须带 X-API-KEY Header 或 query</div>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input value={apiKey} onChange={e => setApiKey(e.target.value)}
                    placeholder="输入一串随机密钥（建议 > 24 字符）"
                    className="flex-1 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
                    style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }} />
                  <button className="btn-ghost" onClick={() => patch({ api_key_protect: apiKey }).then(() => toast.success({ title: "已保存内网 API Key" }))}>保存到服务端</button>
                </div>
              </div>
            </Group>
          )}

          {tab === "ui" && (
            <Group title_en="APPEARANCE" title_zh="外观 & 主题">
              <SelectRow label_en="UI THEME" label_zh="主题" value={theme} options={["sony-industrial", "dark", "light"]} onChange={v => setTheme(v as any)} />
              <div>
                <div className="label-mono">ACCENT · 品牌强调色</div>
                <div className="text-sm mt-0.5 mb-2" style={{ color: "var(--fg-secondary)" }}>与 Melosian 品牌联动默认选用琥珀金。</div>
                <div className="flex items-center gap-2 flex-wrap">
                  {([["amber", "#f59e0b"], ["cobalt", "#3b82f6"], ["emerald", "#10b981"], ["rose", "#f43f5e"]] as const).map(([k, c]) => (
                    <button key={k} onClick={() => setAccent(k as any)}
                      className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
                      style={{ borderColor: accent === k ? c : "var(--border-primary)", backgroundColor: accent === k ? `${c}22` : "var(--bg-secondary)" }}>
                      <span className="h-4 w-4 rounded-full" style={{ backgroundColor: c }} />
                      <span style={{ color: accent === k ? c : "var(--fg-primary)" }}>{k.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
              <SliderWithNumber label_en="UI SCALE" label_zh="界面缩放倍率" value={scale} min={0.8} max={1.5} step={0.05} onCommit={v => setScale(v)} unit="x" />
              <SelectRow label_en="LANGUAGE" label_zh="界面语言" value={settings.language} options={["zh", "en", "ja"]} onChange={v => patch({ language: v as any })} />
              <SelectRow label_en="DEFAULT MASTERING PRESET" label_zh="默认母带预设" value={settings.default_mastering_preset} options={["default", "pop_bright", "hiphop_punch", "warm_vintage", "vocal_focus", "punch_drums"]} onChange={v => patch({ default_mastering_preset: v })} />
              <SelectRow label_en="DEFAULT AEROTONE PRESET" label_zh="默认 AeroTone 预设" value={settings.default_aerotone_preset} options={["default_clarity", "warm_retro", "modern_mid", "bass_focus", "vocal_lucidity", "broadcast_smart"]} onChange={v => patch({ default_aerotone_preset: v })} />
            </Group>
          )}

          {tab === "notify" && (
            <Group title_en="NOTIFICATIONS" title_zh="通知">
              <SwitchRow label_en="NOTIFY ON TASK" label_zh="任务完成时提示" desc="浏览器系统级 Notification" value={settings.notify_on_task} onToggle={v => patch({ notify_on_task: v })} />
              <SwitchRow label_en="NOTIFY ON ERROR" label_zh="任务失败时提示" desc="优先系统弹窗 + 声音" value={settings.notify_on_error} onToggle={v => patch({ notify_on_error: v })} />
              <SwitchRow label_en="NOTIFY SOUND" label_zh="提示音效" desc="完成/失败时播放系统提示音" value={settings.notify_sound} onToggle={v => patch({ notify_sound: v })} />
              <SwitchRow label_en="PREVIEW SOUND" label_zh="播放预览试听" desc="导出完成点击即播放" value={settings.enable_preview_sound} onToggle={v => patch({ enable_preview_sound: v })} />
              <SwitchRow label_en="VISUAL GLOW" label_zh="呼吸光晕动效" desc="主按钮 / 激活状态启用辉光" value={settings.enable_visual_glow} onToggle={v => patch({ enable_visual_glow: v })} />
            </Group>
          )}

          {tab === "data" && (
            <Group title_en="DATA" title_zh="数据维护">
              <SliderWithNumber label_en="DATA RETENTION" label_zh="任务历史保留天数" value={settings.data_retention_days} min={-1} max={3650} step={1} onCommit={v => patch({ data_retention_days: v })} unit="天" />
              <div className="panel p-4" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div className="label-mono">READONLY · 运行时只读项</div>
                <div className="mt-3 space-y-2 text-xs font-mono" style={{ color: "var(--fg-secondary)" }}>
                  <Row k="DB PATH" v={settings.db_path} />
                  <Row k="APP VERSION" v={settings.app_version} />
                  <Row k="FFMPEG PATH" v={settings.ffmpeg_path || "(依赖 ffmpeg-static)"} />
                  <Row k="FFPROBE PATH" v={settings.ffprobe_path || "(依赖 ffprobe-static)"} />
                  <Row k="BUILD TIME" v={settings.build_timestamp || "(构建时注入)"} />
                </div>
              </div>
              <div className="flex items-center justify-between panel p-4" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div>
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>重置全部设置为出厂</div>
                  <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>会从 setting_kv 表删除所有条目并重新 Seed</div>
                </div>
                <button className="btn-ghost" onClick={() => reset().then(() => toast.success({ title: "已重置为出厂设置" }))}>重置</button>
              </div>
            </Group>
          )}

          {tab === "about" && (
            <Group title_en="ABOUT AIRTONES STUDIO" title_zh="关于工作站">
              <div className="panel p-5" style={{ backgroundColor: "var(--bg-primary)" }}>
                <div className="text-sm leading-relaxed space-y-3" style={{ color: "var(--fg-secondary)" }}>
                  <p>版本：<b style={{color: "var(--fg-primary)"}}>v{settings.app_version || "0.1.0"}</b>（<span className="chip chip-accent">单机零登录版</span>）</p>
                  <p>技术栈：NestJS 11 + Fastify + BullMQ + TypeORM SQLite · Vite 6 + React 19 + Tailwind + Radix + Framer Motion + lucide-react</p>
                  <p>品牌强调色：Amber #f59e0b · <span className="chip chip-accent">Melosian Sony Industrial 风格联动</span></p>
                  <p>打包：@yao-pkg/pkg 单二进制（Windows/macOS/Linux）双击自动开浏览器访问 127.0.0.1:4000 · 或内网工作室 Docker Compose 部署</p>
                  <div className="pt-3 border-t" style={{ borderColor: "var(--border-primary)" }}>
                    <div className="label-mono mb-2">COPYRIGHT · 软件说明与版权</div>
                    <p>AeroTone 是 <b style={{ color: "var(--fg-primary)" }}>Melosian Creation</b> 系统的一部分。</p>
                    <p>Melosian Creation 是一套完善音乐内容生态价值变现系统，包括但不限于音乐创作、音乐优化、版权注册、音乐发行（全球 DSP）、音乐分销、YouTube 音乐资产管理、YouTube 白名单、全球收益统计等等。</p>
                    <p>Melosian Creation 是 <b style={{ color: "var(--fg-primary)" }}>IMERL NETWORK LIMITED</b> 的音乐生态产品。</p>
                  </div>
                  <div className="pt-3 border-t space-y-4" style={{ borderColor: "var(--border-primary)" }}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="label-mono">EULA · 用户协议版本</div>
                        <div className="mt-1 text-sm" style={{ color: "var(--fg-primary)" }}>
                          {accepted ? (
                            <span>已接受 v{acceptance?.version ?? version} · {acceptance?.acceptedAt ? new Date(acceptance.acceptedAt).toLocaleString() : "-"}</span>
                          ) : (
                            <span style={{ color: "var(--accent)" }}>尚未接受协议 · 请先接受协议后使用</span>
                          )}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button className="btn-ghost" onClick={() => setShowEula(true)}>
                          重新查看协议
                        </button>
                        <button
                          className="btn-ghost"
                          onClick={() => {
                            if (!confirm("撤销协议同意后，工作站将立即重启并再次要求您确认协议。继续？")) return;
                            resetEula();
                            setTimeout(() => revoke(true), 150);
                          }}
                        >
                          撤销同意并重启
                        </button>
                      </div>
                    </div>

                    <div
                      className="rounded-md border p-4"
                      style={{
                        borderColor: (() => {
                          if (!license) return "var(--border-primary)";
                          if (license.status === "activated") return "rgba(34,197,94,0.55)";
                          if (license.status === "trial") return "var(--border-accent)";
                          return "rgba(239,68,68,0.55)";
                        })(),
                        backgroundColor: (() => {
                          if (!license) return "var(--bg-secondary)";
                          if (license.status === "activated") return "rgba(34,197,94,0.08)";
                          if (license.status === "trial") return "var(--accent-weak)";
                          return "rgba(239,68,68,0.08)";
                        })(),
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={cn("mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border")}
                          style={{
                            borderColor: !license
                              ? "var(--border-primary)"
                              : license.status === "activated"
                                ? "rgba(34,197,94,0.6)"
                                : license.status === "trial"
                                  ? "var(--border-accent)"
                                  : "rgba(239,68,68,0.6)",
                            color: !license
                              ? "var(--fg-muted)"
                              : license.status === "activated"
                                ? "#16a34a"
                                : license.status === "trial"
                                  ? "var(--accent)"
                                  : "#ef4444",
                          }}
                        >
                          <KeyRound size={16} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-3">
                          <div>
                            <div className="label-mono" style={{ color: "var(--fg-muted)" }}>LICENSE · 授权状态（机器码绑定 · 永久免费版）</div>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <span
                                className="chip"
                                style={{
                                  borderColor: !license
                                    ? "var(--border-primary)"
                                    : license.status === "activated"
                                      ? "rgba(34,197,94,0.55)"
                                      : license.status === "trial"
                                        ? "var(--border-accent)"
                                        : "rgba(239,68,68,0.55)",
                                  color: !license
                                    ? "var(--fg-muted)"
                                    : license.status === "activated"
                                      ? "#16a34a"
                                      : license.status === "trial"
                                        ? "var(--accent)"
                                        : "#ef4444",
                                }}
                              >
                                {!license ? "LOADING" : LICENSE_STATUS_LABEL_EN[license.status]}
                              </span>
                              <span className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>
                                {!license ? "正在读取授权状态…" : LICENSE_STATUS_LABEL_ZH[license.status]}
                              </span>
                              {license?.status === "trial" ? (
                                <span className="chip chip-accent">免费试用剩 {license.trial_days_left}/{WEB_LICENSE_TRIAL_DAYS} 天</span>
                              ) : null}
                              {license?.status === "activated" && license.license_key_tail ? (
                                <span className="chip" style={{ borderColor: "rgba(34,197,94,0.55)", color: "#16a34a" }}>尾号 {license.license_key_tail}</span>
                              ) : null}
                              {license?.activated_at ? (
                                <span className="chip">激活于 {new Date(license.activated_at * 1000).toLocaleString()}</span>
                              ) : null}
                            </div>
                            {(license?.status === "expired" || license?.status === "invalid") ? (
                              <div className="mt-2 text-sm" style={{ color: "#ef4444" }}>
                                {license.status === "expired"
                                  ? `免费试用已到期。请立即使用下方【立即激活】按钮进入激活页，向官方微信社群凭机器码申请永久免费激活码。`
                                  : `本机授权无效：${license.error ?? "UNKNOWN"}。请重新核对机器码与激活码，或联系官方社群免费补发。`}
                              </div>
                            ) : null}
                          </div>

                          <div>
                            <div className="flex items-center justify-between">
                              <div className="label-mono" style={{ color: "var(--fg-muted)" }}>MACHINE ID · 本机机器码（用于申请激活码）</div>
                              <div className="flex items-center gap-2">
                                {isPlaceholderMachineId(license?.machine_id_display) ? (
                                  <button
                                    type="button"
                                    className="btn-ghost inline-flex items-center gap-1 !py-1 !px-2 text-[11px]"
                                    style={{ borderColor: "var(--border-accent)", color: "var(--accent)" }}
                                    onClick={() => { void refreshLicense().then(r => { toast.info({ title: r && !isPlaceholderMachineId(r.machine_id_display) ? "机器码已刷新" : "刷新失败，请稍后重试" }); }); }}
                                  >
                                    <RefreshCw size={12} /> 刷新获取真实机器码
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn-ghost inline-flex items-center gap-1 !py-1 !px-2 text-[11px]"
                                    onClick={async () => {
                                      if (!license) return;
                                      try {
                                        await navigator.clipboard.writeText(license.machine_id_display);
                                        toast.success({ title: "机器码已复制", description: license.machine_id_display });
                                      } catch {
                                        toast.warn({ title: "复制失败", description: "请手动选中机器码文本后按 ⌘C / Ctrl+C 复制。" });
                                      }
                                    }}
                                  >
                                    <Copy size={12} /> 复制机器码
                                  </button>
                                )}
                              </div>
                            </div>
                            {isPlaceholderMachineId(license?.machine_id_display) ? (
                              <div className="mt-1 rounded-md border px-3 py-3 text-sm" style={{ borderColor: "rgba(245,158,11,0.5)", backgroundColor: "var(--accent-weak)", color: "var(--accent)" }}>
                                <div className="font-mono text-[10px] uppercase tracking-[0.2em] mb-1">MACHINE ID NOT LOADED</div>
                                <div className="text-xs leading-relaxed">
                                  本机真实机器码还没成功从服务端加载（常见原因：授权接口 404/服务未启动）。
                                  请先点击右上角【刷新获取真实机器码】，或重启工作站。不要用当前显示的占位机器码申请激活码，否则激活会绑定失败。
                                </div>
                              </div>
                            ) : (
                              <div className="mt-1 rounded-md border px-3 py-2 font-mono text-base tracking-[0.16em] select-all" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)", color: "var(--fg-primary)" }}>
                                {license?.machine_id_display ?? "—"}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2 pt-1">
                            <button type="button" className="btn btn-primary inline-flex items-center gap-2" onClick={() => nav(ACTIVATION_ROUTE)}>
                              <KeyRound size={14} /> 立即激活 / 查看激活页
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost inline-flex items-center gap-2"
                              onClick={() => {
                                if (!license?.license_key_tail) {
                                  toast.info({ title: "当前未激活", description: "无需解绑授权。" });
                                  return;
                                }
                                if (!confirm("确认解绑本机授权？解绑后立即回到免费试用状态，可随时凭机器码重新申请激活码。")) return;
                                void revokeLicense().then(() => {
                                  toast.success({ title: "已解绑本机授权", description: "工作站已回到免费试用状态。" });
                                });
                              }}
                            >
                              解绑本机授权
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost inline-flex items-center gap-2 ml-auto"
                              onClick={() => {
                                void refreshLicense().then(() => toast.info({ title: "授权状态已刷新" }));
                              }}
                            >
                              刷新授权信息
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
                      <div className="label-mono mb-2">LICENSE · 使用许可</div>
                      <p className="text-xs leading-relaxed">
                        本软件由 IMERL NETWORK LIMITED 分发，Melosian Creation 版权所有。仅授予单机本地非独占、不可转让的个人与商用使用权；禁止再分发、SaaS 化、反向工程或用于任何在线平台服务。完整条款请点击上方「重新查看协议」。
                      </p>
                    </div>
                  </div>
                  <p className="pt-2 border-t" style={{ borderColor: "var(--border-primary)" }}>出厂默认设置：</p>
                  <pre className="font-mono text-[11px] rounded-md border p-3 overflow-x-auto" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
{JSON.stringify(FACTORY_SETTINGS, null, 2)}
                  </pre>
                </div>
              </div>
              <EulaModal
                forceOpen={showEula}
                allowDismiss={true}
                onDismiss={() => setShowEula(false)}
                onCloseAfterAccept={() => setShowEula(false)}
              />
            </Group>
          )}
        </section>
      </div>
    </div>
  );
}

function Group({ title_en, title_zh, children }: { title_en: string; title_zh: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3">
        <div className="label-mono">{title_en}</div>
        <div className="text-lg font-medium" style={{ color: "var(--fg-primary)" }}>{title_zh}</div>
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function TextRow({ label_en, label_zh, value, onChange }: { label_en: string; label_zh: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
      <div>
        <div className="label-mono">{label_en}</div>
        <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{label_zh}</div>
      </div>
      <input value={value} onChange={e => onChange(e.target.value)}
        className="md:col-span-2 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
        style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }} />
    </div>
  );
}

function SelectRow({ label_en, label_zh, value, options, onChange, hint }: { label_en: string; label_zh: string; value: string; options: string[]; onChange: (v: string) => void; hint?: string }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
      <div>
        <div className="label-mono">{label_en}</div>
        <div className="text-sm" style={{ color: "var(--fg-secondary)" }}>{label_zh}</div>
        {hint && <div className="font-mono text-[10px] uppercase tracking-widest mt-0.5" style={{ color: "var(--fg-muted)" }}>{hint}</div>}
      </div>
      <select value={value} onChange={e => onChange(e.target.value)}
        className="md:col-span-2 rounded-md border px-3 py-2 bg-[var(--bg-primary)] outline-none text-sm"
        style={{ borderColor: "var(--border-primary)", color: "var(--fg-primary)" }}>
        {options.map(o => <option key={o} value={o}>{o.toUpperCase()}</option>)}
      </select>
    </div>
  );
}

function SwitchRow({ label_en, label_zh, desc, value, onToggle }: { label_en: string; label_zh: string; desc?: string; value: boolean; onToggle: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-4 py-3" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
      <div>
        <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{label_zh}</div>
        {desc && <div className="font-mono text-[10px] uppercase tracking-widest mt-0.5" style={{ color: "var(--fg-muted)" }}>{label_en} · {desc}</div>}
      </div>
      <button role="switch" aria-checked={value} onClick={() => onToggle(!value)}
        className={["relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors", value ? "bg-[var(--accent)]" : "bg-[var(--bg-elevated)]"].join(" ")}>
        <span className={["pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform", value ? "translate-x-5" : "translate-x-0"].join(" ")} />
      </button>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <span>{k}</span>
      <span className="truncate max-w-[60%]" style={{ color: "var(--fg-primary)" }}>{v}</span>
    </div>
  );
}
