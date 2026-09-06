import React from "react";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Fingerprint, Info, Music2, FileText, Globe2 } from "lucide-react";

const FORMAT_PARTS = [
  { code: "GX", label_zh: "国家码", label_en: "COUNTRY", desc: "两位大写字母，iMerl Network 专属登记国/地区。" },
  { code: "KSP", label_zh: "登记者码", label_en: "REGISTRANT", desc: "三位字母数字，iMerl Network 专属登记者码。" },
  { code: "YY", label_zh: "年份", label_en: "YEAR", desc: "两位数字，标识录制/发行年份。" },
  { code: "NNNNN", label_zh: "序号", label_en: "DESIGNATION", desc: "五位数字，由登记者自行分配的流水号。" },
];

export function IsrcPage(): React.ReactElement {
  const { t } = useTranslation(["distribution", "common"]);
  const STEPS = [
    { title_zh: t("isrc.step1_title"), title_en: "TRACK METADATA", desc: "曲名、艺人名、词曲作者、时长、词曲版权与录音版权归属。" },
    { title_zh: t("isrc.step2_title"), title_en: "SUBMIT RELEASE", desc: "通过合作发行方录入元数据，系统为每条录音分配唯一 ISRC 编码。" },
    { title_zh: t("isrc.step3_title"), title_en: "ISSUE & SYNC", desc: "编码核发后回写至发行系统，随全球上架同步注册至各 DSP 平台。" },
  ];
  return (
    <div className="mx-auto max-w-5xl px-6 py-8 space-y-6">
      {/* HERO */}
      <section className="panel relative overflow-hidden p-8">
        <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(600px 280px at 90% -20%, var(--accent-weak), transparent 60%)" }} />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="chip chip-accent">{t("isrc.title_en")}</span>
            <span className="chip">单机版 · 宣传展示</span>
          </div>
          <h1 className="text-3xl font-light tracking-tight" style={{ color: "var(--fg-primary)" }}>
            {t("isrc.title_zh")}
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            {t("isrc.subtitle")}
          </p>
        </div>
      </section>

      {/* FORMAT */}
      <section className="panel p-6">
        <div className="flex items-center gap-2 mb-1">
          <Fingerprint size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">CODE FORMAT · 编码格式</span>
        </div>
        <p className="text-sm mb-4" style={{ color: "var(--fg-secondary)" }}>12 位字母数字，固定结构如下（iMerl Network 专属前缀 GXKSP）：</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {FORMAT_PARTS.map(p => (
            <div key={p.code} className="rounded-md border p-4" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="font-mono text-xl tracking-widest" style={{ color: "var(--accent)" }}>{p.code}</div>
              <div className="label-mono mt-2">{p.label_en}</div>
              <div className="text-sm mt-0.5" style={{ color: "var(--fg-secondary)" }}>{p.label_zh}</div>
              <div className="text-xs mt-2 leading-relaxed" style={{ color: "var(--fg-muted)" }}>{p.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* STEPS */}
      <section className="panel">
        <div className="flex items-center gap-2 border-b px-6 py-4" style={{ borderColor: "var(--border-primary)" }}>
          <FileText size={16} style={{ color: "var(--accent)" }} />
          <span className="label-mono">WORKFLOW · 申请流程</span>
        </div>
        <div className="grid grid-cols-1 gap-4 p-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title_en} className="rounded-md border p-5" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)" }}>
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
                  {i + 1}
                </div>
                <span className="label-mono">{s.title_en}</span>
              </div>
              <div className="text-base font-medium mt-3" style={{ color: "var(--fg-primary)" }}>{s.title_zh}</div>
              <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>{s.desc}</p>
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
            <Music2 size={14} style={{ color: "var(--accent)" }} />
            <span className="label-mono">单机版说明</span>
          </div>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: "var(--fg-secondary)" }}>
            本页面为发行流程的宣传展示。单机版不直接对接版权登记机构，实际 ISRC 申请请通过 Melosian Creation
            合作发行网络（IMERL NETWORK LIMITED）或当地音乐版权协会办理。
          </p>
        </div>
      </section>
    </div>
  );
}
