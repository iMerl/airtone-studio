import React from "react";
import { Globe2, Rocket, Info, CheckCircle2, Music4 } from "lucide-react";

interface DspGroup {
  region_zh: string;
  region_en: string;
  platforms: string[];
}

const DSP_GROUPS: DspGroup[] = [
  { region_zh: "全球平台", region_en: "GLOBAL", platforms: ["Spotify", "Apple Music", "YouTube Music", "Amazon Music", "Deezer", "TikTok", "Instagram / Facebook", "SoundCloud"] },
  { region_zh: "中国大陆", region_en: "CHINA", platforms: ["QQ音乐", "网易云音乐", "酷狗音乐", "酷我音乐", "汽水音乐（抖音）", "咪咕音乐"] },
  { region_zh: "北美", region_en: "NORTH AMERICA", platforms: ["Pandora", "iHeartRadio", "Tidal", "Bandcamp", "Slacker Radio"] },
  { region_zh: "欧洲", region_en: "EUROPE", platforms: ["Qobuz", "Napster", "7digital", "Yandex Music", "AWA"] },
  { region_zh: "亚太及其他", region_en: "ASIA & MORE", platforms: ["Line Music", "Melon", "Bugs", "Genie", "JOOX", "Gaana", "JioSaavn", "Anghami", "Boomplay"] },
];

const FEATURES = [
  { title_zh: "一键上架", title_en: "ONE-CLICK", desc: "母带完成后直接进入发行流程，元数据与音频一次提交。" },
  { title_zh: "全球分发", title_en: "GLOBAL REACH", desc: "覆盖 40+ 主流音乐平台与短视频平台，统一管理版税。" },
  { title_zh: "版权保护", title_en: "RIGHTS", desc: "绑定 ISRC 编码，追踪播放与收益，保护录音版权。" },
];

export function ReleasePage(): React.ReactElement {
  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* HERO */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="chip chip-accent">GLOBAL RELEASE</span>
            <span className="chip">单机版 · 宣传展示</span>
          </div>
          <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            全球发行 <span style={{ color: "var(--accent)" }}>让作品触达每一位听众</span>
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            将已完成母带的作品分发至全球主流音乐平台。AirTone Studio 单机版在此展示发行能力，
            正式发行通过 Melosian Creation 发行网络（IMERL NETWORK LIMITED）完成。
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {FEATURES.map(f => (
              <div key={f.title_en} className="flex items-center gap-2 rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
                <CheckCircle2 size={14} style={{ color: "var(--accent)" }} />
                <div>
                  <div className="text-sm font-medium" style={{ color: "var(--fg-primary)" }}>{f.title_zh}</div>
                  <div className="font-mono text-[9px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{f.title_en}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* DSP PLATFORMS */}
      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <Globe2 size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">DSP PLATFORMS · 发行平台</span>
        </div>
        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-2">
          {DSP_GROUPS.map(g => (
            <div key={g.region_en} className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="flex items-center justify-between mb-3">
                <span className="text-base font-medium" style={{ color: "var(--fg-primary)" }}>{g.region_zh}</span>
                <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--accent)" }}>{g.region_en}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {g.platforms.map(p => (
                  <span key={p} className="chip">{p}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* NOTICE */}
      <section className="panel p-6 flex gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
          <Info size={18} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <Rocket size={14} style={{ color: "var(--accent)" }} />
            <span className="label-mono">单机版说明</span>
          </div>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            本页面为全球发行能力的宣传展示。单机版专注本地音频处理，不直接对接发行平台；
            正式上架请通过 Melosian Creation 合作发行网络提交，母带与分轨可直接复用 AirTone Studio 的本地成果。
          </p>
        </div>
      </section>
    </div>
  );
}
