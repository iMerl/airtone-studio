import React, { useMemo, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard, AudioLines, SlidersVertical, AudioWaveform, Music3,
  Settings as SettingsIcon, Zap, Activity, ChevronDown, UserCircle2,
  Globe2, BadgeCheck, Globe,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface NavChild {
  to: string;
  icon: LucideIcon;
  label_zh: string;
  label_en: string;
}

interface NavItem {
  to?: string;
  icon: LucideIcon;
  label_zh: string;
  label_en: string;
  group: string;
  badge?: string;
  children?: NavChild[];
}

const NAV: NavItem[] = [
  { to: "/dashboard",            icon: LayoutDashboard,  label_zh: "总览中心",    label_en: "DASHBOARD",        group: "概览" },
  { to: "/aerotone/create",      icon: AudioWaveform,        label_zh: "物理音色",    label_en: "AEROTONE",       group: "音频处理", badge: "6 DSP 链" },
  { to: "/mastering/create",     icon: AudioLines,       label_zh: "智能母带",    label_en: "SMART MASTERING", group: "音频处理", badge: "智能" },
  { to: "/stem/create",          icon: Music3,              label_zh: "音乐分轨",    label_en: "STEM SEPARATION", group: "音频处理", badge: "Demucs" },
  { to: "/mastering/tasks",      icon: Activity,        label_zh: "任务列表",    label_en: "TASKS",            group: "音频处理" },
  { icon: Globe2, label_zh: "音乐发行", label_en: "DISTRIBUTION", group: "音乐发行", children: [
    { to: "/distribution/isrc",    icon: BadgeCheck, label_zh: "申请ISRC",  label_en: "APPLY ISRC" },
    { to: "/distribution/release", icon: Globe,      label_zh: "全球发行",  label_en: "GLOBAL RELEASE" },
  ] },
  { to: "/settings",             icon: SettingsIcon,    label_zh: "偏好设置",    label_en: "SETTINGS",         group: "系统" },
];

const GROUP_ORDER = ["概览", "音频处理", "音乐发行", "系统"];

export function AppLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  const [userOpen, setUserOpen] = useState(false);
  const loc = useLocation();

  const grouped = useMemo(() => {
    const m: Record<string, typeof NAV> = {};
    for (const n of NAV) (m[n.group] ??= []).push(n);
    return m;
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden">
      {/* ============ SideNav w-72 ============= */}
      <aside className="flex h-full w-[288px] shrink-0 flex-col border-r" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
        <div className="flex items-center gap-3 px-6 py-5 border-b" style={{ borderColor: "var(--border-primary)" }}>
          <div className="flex h-9 w-9 items-center justify-center rounded-md border" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)", boxShadow: "var(--glow)" }}>
            <Zap size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-semibold tracking-tight" style={{ color: "var(--fg-primary)" }}>AirTone Studio</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.25em]" style={{ color: "var(--fg-muted)" }}>v0.1 · 单机版</div>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {GROUP_ORDER.map(g => grouped[g] && (
            <div key={g}>
              <div className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{g}</div>
              <div className="space-y-1">
                {grouped[g]!.map(n => n.children ? (
                  <ExpandableNavItem key={n.label_en} item={n} currentPath={loc.pathname} />
                ) : (
                  <NavLink key={n.to} to={n.to!} className={({ isActive }) => cn("sidenav-item", isActive || loc.pathname.startsWith(n.to! + "/") ? "active" : "")}>
                    <n.icon size={16} className="shrink-0" />
                    <span className="flex-1 truncate">{n.label_zh}</span>
                    {n.badge && <span className={cn("chip", n.label_zh === "物理音色" ? "chip-accent" : "")}>{n.badge}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t p-3" style={{ borderColor: "var(--border-primary)" }}>
          <button onClick={() => setUserOpen(v => !v)} className="flex w-full items-center gap-3 rounded-md border px-3 py-2" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)" }}>
            <UserCircle2 size={20} style={{ color: "var(--fg-muted)" }} />
            <div className="min-w-0 flex-1 text-left">
              <div className="text-sm" style={{ color: "var(--fg-primary)" }}>本地创作者</div>
              <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>单机模式</div>
            </div>
            <ChevronDown size={14} style={{ color: "var(--fg-muted)" }} />
          </button>
          {userOpen && (
            <div className="mt-2 rounded-md border p-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
              <div className="font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: "var(--fg-muted)" }}>关于本工作站</div>
              <ul className="space-y-1 list-disc pl-4">
                <li>纯 B/S 架构 · 全 TypeScript 栈</li>
                <li>单机零登录 · 可选内网 API Key 保护</li>
                <li>Melosian Amber #f59e0b 风格联动</li>
              </ul>
            </div>
          )}
        </div>

        <div className="border-t px-4 py-3" style={{ borderColor: "var(--border-primary)" }}>
          <div className="text-[10px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
            <div>© AirTone Studio · Melosian Creation 系统的一部分</div>
            <div className="mt-0.5">IMERL NETWORK LIMITED</div>
          </div>
        </div>
      </aside>

      {/* ============ Main ============= */}
      <main className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-4 border-b px-6 backdrop-blur" style={{ borderColor: "var(--border-primary)", backgroundColor: "rgba(11,11,13,0.72)" }}>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>
              {NAV.find(n => (n.to != null && loc.pathname.startsWith(n.to.replace(/\/[^/]*$/, ""))) || n.to === "/" + loc.pathname.split("/")[1])?.label_en ?? "WORKSPACE"}
            </span>
            <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>{NAV.find(n => n.to != null && loc.pathname.startsWith(n.to))?.label_zh ?? "—"}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="chip">数据 / Data</div>
            <div className="chip chip-accent">Sony Industrial</div>
          </div>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}

function ExpandableNavItem({ item, currentPath }: { item: NavItem; currentPath: string }): React.ReactElement {
  const childActive = item.children?.some(c => currentPath === c.to || currentPath.startsWith(c.to + "/")) ?? false;
  const [open, setOpen] = useState(childActive);

  return (
    <div>
      <button onClick={() => setOpen(v => !v)} className={cn("sidenav-item", childActive && "active")}>
        <item.icon size={16} className="shrink-0" />
        <span className="flex-1 truncate">{item.label_zh}</span>
        <ChevronDown size={14} style={{ color: "var(--fg-muted)" }} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-1 space-y-1 pl-3">
          {item.children?.map(c => (
            <NavLink key={c.to} to={c.to} className={({ isActive }) => cn("sidenav-item", isActive && "active")}>
              <c.icon size={16} className="shrink-0" />
              <span className="flex-1 truncate">{c.label_zh}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
