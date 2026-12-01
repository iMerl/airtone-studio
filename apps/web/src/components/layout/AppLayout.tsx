import React, { useMemo, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, AudioLines, SlidersVertical, AudioWaveform, Music3,
  Settings as SettingsIcon, Zap, Activity, ChevronDown, UserCircle2,
  Globe2, Globe, KeyRound, FileText, FileSearch, ScanSearch, Sparkles,
  Coins, Rocket, ChartLine, Users, ShieldCheck, Bell,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLicense } from "@/contexts/LicenseContext";
import { useSettings } from "@/contexts/SettingsContext";
import { useDistribution } from "@/contexts/DistributionContext";
import { ACTIVATION_ROUTE, LICENSE_STATUS_LABEL_EN, LICENSE_STATUS_LABEL_ZH } from "@/constants/license";
import { useTranslation } from "react-i18next";

interface NavChild {
  to: string;
  icon: LucideIcon;
  key: string;
}

interface NavItem {
  to?: string;
  icon: LucideIcon;
  key: string;
  groupKey: "overview" | "audio" | "distribution" | "system";
  badge?: string;
  children?: NavChild[];
}

const NAV: NavItem[] = [
  { to: "/dashboard",            icon: LayoutDashboard,  key: "items.dashboard",     groupKey: "overview" },
  { to: "/aerotone/create",      icon: AudioWaveform,   key: "items.aerotone",      groupKey: "audio",   badge: "items.aerotone.badge" },
  { to: "/mastering/create",     icon: AudioLines,      key: "items.mastering",     groupKey: "audio",   badge: "items.mastering.badge" },
  { to: "/stem/create",          icon: Music3,          key: "items.stem",          groupKey: "audio",   badge: "items.stem.badge" },
  { to: "/lyrics/create",        icon: FileText,        key: "items.lyrics",        groupKey: "audio",   badge: "items.lyrics.badge" },
  { icon: FileSearch, key: "items.forensics", groupKey: "audio", children: [
    { to: "/forensics/create",  icon: ScanSearch, key: "items.forensics.detect" },
    { to: "/forensics/cleanup", icon: Sparkles,   key: "items.forensics.cleanup" },
    { to: "/forensics/tasks",   icon: Activity,   key: "items.forensics.tasks" },
  ] },
  { to: "/mastering/tasks",      icon: Activity,        key: "items.tasks",         groupKey: "audio" },
  { icon: Globe2, key: "items.distribution", groupKey: "distribution", children: [
    { to: "/distribution/account",       icon: UserCircle2, key: "items.distribution.account" },
    { to: "/distribution/releases",      icon: Globe,       key: "items.distribution.releases" },
    { to: "/distribution/entities",      icon: Users,       key: "items.distribution.entities" },
    { to: "/distribution/release/new",   icon: Rocket,      key: "items.distribution.builder" },
    { to: "/distribution/quota",         icon: Coins,       key: "items.distribution.quota" },
    { to: "/distribution/revenue",       icon: ChartLine,   key: "items.distribution.revenue" },
    { to: "/distribution/youtube-whitelist", icon: ShieldCheck, key: "items.distribution.whitelist" },
    { to: "/distribution/notifications", icon: Bell,        key: "items.distribution.notifications" },
  ] },
  { to: "/settings",             icon: SettingsIcon,   key: "items.settings",      groupKey: "system" },
];

const GROUP_ORDER: readonly NavItem["groupKey"][] = ["overview", "audio", "distribution", "system"];

export function AppLayout({ children }: { children: React.ReactNode }): React.ReactElement {
  const [userOpen, setUserOpen] = useState(false);
  const loc = useLocation();
  const nav = useNavigate();
  const { info, loading: licenseLoading } = useLicense();
  const { settings } = useSettings();
  const { unreadCount } = useDistribution();
  const { t } = useTranslation(["nav", "common"]);

  const grouped = useMemo(() => {
    const m: Record<string, typeof NAV> = {};
    for (const n of NAV) (m[n.groupKey] ??= []).push(n);
    return m;
  }, []);

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* ============ SideNav w-72 ============= */}
      <aside className="flex h-full w-[288px] shrink-0 flex-col border-r" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-primary)" }}>
        <div className="flex items-center gap-3 px-6 py-5 border-b" style={{ borderColor: "var(--border-primary)" }}>
          <div className="flex h-9 w-9 items-center justify-center rounded-md border" style={{ borderColor: "var(--border-accent)", backgroundColor: "var(--accent-weak)", color: "var(--accent)", boxShadow: "var(--glow)" }}>
            <Zap size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-semibold tracking-tight" style={{ color: "var(--fg-primary)" }}>{t("common:app_name")}</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.25em]" style={{ color: "var(--fg-muted)" }}>
              {settings.app_version ? `v${settings.app_version} · ` : ""}{t("common:app_version_label")}
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {GROUP_ORDER.map(g => grouped[g] && (
            <div key={g}>
              <div className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>{t(`nav:group.${g}` as any)}</div>
              <div className="space-y-1">
                {grouped[g]!.map(n => n.children ? (
                  <ExpandableNavItem key={n.key} item={n} currentPath={loc.pathname} unreadCount={unreadCount} t={t as unknown as AppT} />
                ) : (
                  <NavLink key={n.to} to={n.to!} className={({ isActive }) => cn("sidenav-item", isActive || loc.pathname.startsWith(n.to! + "/") ? "active" : "")}>
                    <n.icon size={16} className="shrink-0" />
                    <span className="flex-1 truncate">{t(`nav:${n.key}.label_zh` as any)}</span>
                    {n.badge && <span className={cn("chip", n.key === "items.aerotone" ? "chip-accent" : "")}>{t(`nav:${n.badge}` as any)}</span>}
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
              <div className="text-sm" style={{ color: "var(--fg-primary)" }}>{t("common:local_creator")}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest" style={{ color: "var(--fg-muted)" }}>{t("common:standalone_mode")}</div>
            </div>
            <ChevronDown size={14} style={{ color: "var(--fg-muted)" }} />
          </button>
          {userOpen && (
            <div className="mt-2 rounded-md border p-3 text-xs" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-secondary)", color: "var(--fg-secondary)" }}>
              <div className="font-mono text-[10px] uppercase tracking-widest mb-2" style={{ color: "var(--fg-muted)" }}>{t("nav:user_panel.about_title")}</div>
              <ul className="space-y-1 list-disc pl-4">
                <li>{t("common:desc.copyright_lines.line1")}</li>
                <li>{t("common:desc.copyright_lines.line2")}</li>
                <li>{t("common:desc.copyright_lines.line3")}</li>
              </ul>
            </div>
          )}
        </div>

        <div className="border-t px-4 py-3" style={{ borderColor: "var(--border-primary)" }}>
          <button
            type="button"
            onClick={() => nav(ACTIVATION_ROUTE)}
            className="mb-3 flex w-full items-center gap-3 rounded-md border px-3 py-2 text-left"
            style={{
              borderColor: (() => {
                if (licenseLoading || !info) return "var(--border-primary)";
                if (info.status === "activated") return "rgba(34,197,94,0.55)";
                if (info.status === "free") return "var(--border-accent)";
                return "rgba(239,68,68,0.55)";
              })(),
              backgroundColor: (() => {
                if (licenseLoading || !info) return "var(--bg-secondary)";
                if (info.status === "activated") return "rgba(34,197,94,0.08)";
                if (info.status === "free") return "var(--accent-weak)";
                return "rgba(239,68,68,0.08)";
              })(),
            }}
          >
            <div
              className="flex h-8 w-8 items-center justify-center rounded-md border"
              style={{
                borderColor: (() => {
                  if (licenseLoading || !info) return "var(--border-primary)";
                  if (info.status === "activated") return "rgba(34,197,94,0.6)";
                  if (info.status === "free") return "var(--border-accent)";
                  return "rgba(239,68,68,0.6)";
                })(),
                color: (() => {
                  if (licenseLoading || !info) return "var(--fg-muted)";
                  if (info.status === "activated") return "#16a34a";
                  if (info.status === "free") return "var(--accent)";
                  return "#ef4444";
                })(),
              }}
            >
              <KeyRound size={14} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span
                  className="font-mono text-[10px] uppercase tracking-[0.2em]"
                  style={{ color: licenseLoading || !info ? "var(--fg-muted)" : (info.status === "activated" ? "#16a34a" : (info.status === "free" ? "var(--accent)" : "#ef4444")) }}
                >
                  {licenseLoading || !info ? t("common:status_en.loading") : LICENSE_STATUS_LABEL_EN[info.status]}
                </span>
                {!licenseLoading && info?.status === "activated" ? (
                  <span className="chip" style={{ borderColor: "rgba(34,197,94,0.6)", color: "#16a34a" }}>{LICENSE_STATUS_LABEL_ZH.activated}</span>
                ) : null}
                {!licenseLoading && info?.status === "free" ? (
                  <span className="chip chip-accent">{LICENSE_STATUS_LABEL_ZH.free}</span>
                ) : null}
                {!licenseLoading && info?.status === "invalid" ? (
                  <span className="chip" style={{ borderColor: "rgba(239,68,68,0.6)", color: "#ef4444" }}>{LICENSE_STATUS_LABEL_ZH.invalid}</span>
                ) : null}
              </div>
              <div className="mt-0.5 truncate text-xs" style={{ color: "var(--fg-secondary)" }}>
                {licenseLoading || !info
                  ? t("common:status.loading_license")
                  : LICENSE_STATUS_LABEL_ZH[info.status] + (info.license_key_tail ? ` · 尾号 ${info.license_key_tail}` : "")}
              </div>
            </div>
          </button>

          <div className="text-[10px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
            <div>{t("nav:footer.copyright")}</div>
            <div className="mt-0.5">{t("nav:footer.publisher")}</div>
          </div>
        </div>
      </aside>

      {/* ============ Main ============= */}
      <main className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-4 border-b px-6 backdrop-blur" style={{ borderColor: "var(--border-primary)", backgroundColor: "rgba(11,11,13,0.72)" }}>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: "var(--fg-muted)" }}>
              {loc.pathname === ACTIVATION_ROUTE
                ? "ACTIVATION"
                : NAV.find(n => (n.to != null && loc.pathname.startsWith(n.to.replace(/\/[^/]*$/, ""))) || n.to === "/" + loc.pathname.split("/")[1]) ? t(`nav:${NAV.find(n => (n.to != null && loc.pathname.startsWith(n.to.replace(/\/[^/]*$/, ""))) || n.to === "/" + loc.pathname.split("/")[1])!.key}.label_en` as any) : t("nav:breadcrumb.workspace")}
            </span>
            <span className="text-sm" style={{ color: "var(--fg-secondary)" }}>
              {loc.pathname === ACTIVATION_ROUTE
                ? t("nav:breadcrumb.activation")
                : NAV.find(n => n.to != null && loc.pathname.startsWith(n.to)) ? t(`nav:${NAV.find(n => n.to != null && loc.pathname.startsWith(n.to))!.key}.label_zh` as any) : "—"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="chip">{t("common:label_en.data")}</div>
            <div className="chip chip-accent">{t("common:chip.sony_industrial")}</div>
            {!licenseLoading && info ? (
              info.status === "activated" ? (
                <span className="chip" style={{ borderColor: "rgba(34,197,94,0.55)", color: "#16a34a" }}>{LICENSE_STATUS_LABEL_ZH.activated}</span>
              ) : info.status === "free" ? (
                <span className="chip chip-accent">{LICENSE_STATUS_LABEL_ZH.free}</span>
              ) : (
                <span className="chip" style={{ borderColor: "rgba(239,68,68,0.55)", color: "#ef4444" }}>{LICENSE_STATUS_LABEL_ZH.invalid}</span>
              )
            ) : null}
          </div>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto relative">
          {children}
        </div>
      </main>
    </div>
  );
}

type AppT = (k: string, opts?: any) => string;

function ExpandableNavItem({ item, currentPath, unreadCount, t }: { item: NavItem; currentPath: string; unreadCount: number; t: AppT }): React.ReactElement {
  const childActive = item.children?.some(c => currentPath === c.to || currentPath.startsWith(c.to + "/")) ?? false;
  const [open, setOpen] = useState(childActive);

  return (
    <div>
      <button onClick={() => setOpen(v => !v)} className={cn("sidenav-item", childActive && "active")}>
        <item.icon size={16} className="shrink-0" />
        <span className="flex-1 truncate">{t(`nav:${item.key}.label_zh` as any)}</span>
        <ChevronDown size={14} style={{ color: "var(--fg-muted)" }} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-1 space-y-1 pl-3">
          {item.children?.map(c => {
            // 通知未读角标：仅在通知入口显示
            const badge = c.to === "/distribution/notifications" ? unreadCount : 0;
            return (
              <NavLink key={c.to} to={c.to} className={({ isActive }) => cn("sidenav-item", isActive && "active")}>
                <c.icon size={16} className="shrink-0" />
                <span className="flex-1 truncate">{t(`nav:${c.key}.label_zh` as any)}</span>
                {badge > 0 ? (
                  <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-mono text-[10px]" style={{ backgroundColor: "var(--accent)", color: "#0b0b0d" }}>
                    {badge > 9 ? "9+" : badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}
