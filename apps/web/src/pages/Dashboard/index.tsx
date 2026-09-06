import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { AudioLines, Sparkles, CheckCircle2, Clock3, XCircle, TrendingUp, Music2, Activity, ArrowRight } from "lucide-react";
import { useApiKey } from "@/contexts/ApiKeyContext";
import { useSettings } from "@/contexts/SettingsContext";
import { fmtDate } from "@/lib/utils";
import type { TaskRO } from "@airtone/shared";

interface DashboardRO {
  total: number;
  processing: number;
  completed_24h: number;
  failed: number;
  avg_mastering_ms: number;
  avg_aerotone_ms: number;
  recent: TaskRO[];
}

const DEFAULT_DASH: DashboardRO = {
  total: 0, processing: 0, completed_24h: 0, failed: 0, avg_mastering_ms: 0, avg_aerotone_ms: 0, recent: [],
};

const STATUS_STYLES: Record<string, { fg: string; bg: string; border: string }> = {
  completed:  { fg: "var(--success)", bg: "rgba(16,185,129,.1)",  border: "var(--success)" },
  processing: { fg: "var(--accent)",  bg: "var(--accent-weak)",    border: "var(--accent)" },
  pending:    { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
  queued:     { fg: "var(--info)",    bg: "rgba(59,130,246,.1)",   border: "var(--info)" },
  failed:     { fg: "var(--error)",   bg: "rgba(239,68,68,.1)",    border: "var(--error)" },
  cancelled:  { fg: "var(--fg-muted)",bg: "var(--bg-tertiary)",    border: "var(--border-primary)" },
};

export function DashboardPage(): React.ReactElement {
  const { fetchWithAuth } = useApiKey();
  const { settings } = useSettings();
  const [data, setData] = useState<DashboardRO>(DEFAULT_DASH);
  const [selftest, setSelftest] = useState<any>(null);

  useEffect(() => {
    fetchWithAuth("/api/tasks/dashboard").then(r => r.ok ? r.json() : DEFAULT_DASH).then(setData);
    fetchWithAuth("/api/diagnostics/selftest?skip_queue=1").then(r => r.ok ? r.json() : null).then(setSelftest);
  }, [fetchWithAuth]);

  return (
    <div className="mx-auto max-w-7xl px-6 py-8 space-y-6">
      {/* ============ HERO ============ */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{
          background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)"
        }} />
        <div className="relative grid grid-cols-1 gap-6 lg:grid-cols-3 items-center">
          <div className="lg:col-span-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <span className="chip chip-accent">Sony Industrial · Amber</span>
              <span className="chip">Melosian 品牌联动</span>
              <span className="chip">单机零登录模式</span>
            </div>
            <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
              欢迎回来，创作者 <span style={{ color: "var(--accent)" }}>— 让每首作品达到发行级标准。</span>
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
              AirTone Studio 提供 <b style={{color: "var(--fg-primary)"}}>智能母带</b>（7 平台响度适配）与
              <b style={{color: "var(--fg-primary)"}}> 物理音色增强</b>（磁带/胆管/箱体脉冲 IR 6 DSP 链）两条工作流。
              所有处理均在本地完成，音频文件不出本机、无需联网，即点即用。
            </p>
            <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
              免费使用：默认 14 天免费试用全部功能；加入官方微信社群、凭机器码领取永久激活码后，即可永久免费使用。
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link to="/mastering/create" className="btn-primary min-w-[200px]">
                <Sparkles size={16} /> <span className="font-mono text-[10px] uppercase tracking-widest mr-1 opacity-80">NEW</span> 开始智能母带
              </Link>
              <Link to="/aerotone/create" className="btn-ghost min-w-[200px]">
                <AudioLines size={16} /> AeroTone 音色增强
              </Link>
              <div className="ml-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest" style={{color: "var(--fg-muted)"}}>
                {selftest?.ok ? <CheckCircle2 size={14} style={{color: "var(--success)"}} /> : <Clock3 size={14} />}
                Self-test {selftest?.ok ? "PASS" : selftest ? "SKIP" : "..."}
              </div>
            </div>
          </div>
          <div className="lg:col-span-1">
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="panel-elevated p-5" style={{ boxShadow: "var(--glow)" }}>
              <div className="flex items-center justify-between">
                <span className="label-mono">System Runtime</span>
                <Activity size={14} style={{ color: "var(--accent)" }} />
              </div>
              <div className="mt-4 space-y-3">
                <Row label="DSP 引擎" value={settings?.dsp_engine.toUpperCase() ?? "FFmpeg"} sub={settings?.app_version ? `v${settings.app_version}` : ""} />
                <Row label="并发任务" value={String(settings?.ffmpeg_concurrency ?? 2)} sub="可在设置调整" />
                <Row label="默认母带预设" value={settings?.default_mastering_preset ?? "default"} />
                <Row label="IR 资源" value={settings?.default_ir_id ? `#${settings.default_ir_id}` : "—"} sub="磁带/工作室/SM57/JCM800" />
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ============ 3 KPI ============ */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi accent title_en="TOTAL JOBS" title_zh="累计处理任务" value={data.total} icon={Music2} trend="+0 周同比" color="var(--accent)" />
        <Kpi title_en="PROCESSING" title_zh="当前处理中" value={data.processing} icon={TrendingUp} trend="队列实时" color="var(--info)" />
        <Kpi title_en="24H SUCCESS" title_zh="近 24 小时完成" value={data.completed_24h} icon={CheckCircle2} trend={data.failed > 0 ? `${data.failed} 失败` : "无失败"} color={data.failed > 0 ? "var(--error)" : "var(--success)"} />
      </section>

      {/* ============ Recent 10 ============ */}
      <section className="panel">
        <div className="flex items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <div>
            <div className="label-mono">RECENT TASKS · 最近 10 条</div>
            <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>点击任意行进入任务详情（进度 · 报告 · 下载）</div>
          </div>
          <Link to="/mastering/tasks" className="btn-ghost">
            查看全部 <ArrowRight size={14} />
          </Link>
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-primary)" }}>
          {data.recent.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-center" style={{ color: "var(--fg-muted)" }}>
              <Sparkles size={36} style={{ color: "var(--accent)", opacity: 0.5 }} />
              <div className="label-mono">NO JOBS YET</div>
              <p className="text-sm" style={{ color: "var(--fg-secondary)" }}>暂无任务，从右上角「开始智能母带」创建你的第一个任务吧。</p>
            </div>
          )}
          {data.recent.map(t => {
            const s = STATUS_STYLES[t.status] ?? STATUS_STYLES.pending!;
            return (
              <Link key={t.id} to={t.module === "aerotone" ? `/tasks/${t.id}` : `/mastering/tasks/${t.id}`}
                className="flex items-center gap-4 px-5 py-3 hover:bg-[var(--bg-hover)] transition-colors">
                <div className="flex h-8 w-8 items-center justify-center rounded-md border shrink-0"
                  style={{ borderColor: s.border, backgroundColor: s.bg, color: s.fg }}>
                  {t.status === "completed" ? <CheckCircle2 size={14} /> :
                   t.status === "failed" ? <XCircle size={14} /> :
                   t.status === "processing" ? <Clock3 size={14} className="animate-pulse" /> :
                   <Sparkles size={14} />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate" style={{ color: "var(--fg-primary)" }}>{t.title}</div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="chip">{t.module}</span>
                    <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{fmtDate(t.created_at)}</span>
                    {t.duration_fmt && <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>时长 {t.duration_fmt}</span>}
                  </div>
                </div>
                <div className="w-[45%] hidden md:block">
                  {t.status === "processing" && (
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--bg-tertiary)" }}>
                      <div className="h-full rounded-full" style={{ width: `${t.progress}%`, backgroundColor: "var(--accent)" }} />
                    </div>
                  )}
                </div>
                <span className="chip shrink-0" style={{ color: s.fg, borderColor: s.border, backgroundColor: s.bg }}>{t.status}</span>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="label-mono">{label}</div>
      <div className="text-right">
        <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{value}</div>
        {sub && <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{sub}</div>}
      </div>
    </div>
  );
}

function Kpi({ title_en, title_zh, value, accent, icon: Icon, trend, color }: any) {
  return (
    <motion.div whileHover={{ y: -2 }} className={["panel p-5", accent ? "border-[var(--accent)]" : ""].join(" ")} style={accent ? { borderWidth: 1, boxShadow: "var(--glow)" } : {}}>
      <div className="flex items-center justify-between">
        <div>
          <div className="label-mono">{title_en}</div>
          <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>{title_zh}</div>
        </div>
        <div className="flex h-9 w-9 items-center justify-center rounded-md border" style={{ borderColor: color, backgroundColor: color + "22", color }}>
          <Icon size={18} />
        </div>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3">
        <div className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>{value}</div>
        <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{trend}</div>
      </div>
    </motion.div>
  );
}
