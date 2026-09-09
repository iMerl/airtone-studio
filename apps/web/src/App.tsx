import React, { useEffect } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext.js";
import { SettingsProvider } from "./contexts/SettingsContext.js";
import { ApiKeyProvider } from "./contexts/ApiKeyContext.js";
import { LicenseProvider, useLicense } from "./contexts/LicenseContext.js";
import { ToastProvider } from "./components/ui/toast.js";
import { I18nProvider } from "./i18n/I18nProvider.js";
import { useTranslation } from "react-i18next";
import { AppLayout } from "./components/layout/AppLayout.js";
import { DashboardPage } from "./pages/Dashboard/index.js";
import { MasteringCreatePage } from "./pages/Mastering/Create/index.js";
import { StemCreatePage } from "./pages/Stem/Create/index.js";
import { LyricsCreatePage } from "./pages/Lyrics/Create/index.js";
import { MasteringListPage } from "./pages/Mastering/List/index.js";
import { TaskDetailPage } from "./pages/Tasks/Detail/index.js";
import { SettingsPage } from "./pages/Settings/index.js";
import { NotFoundPage } from "./pages/NotFound/index.js";
import { IsrcPage } from "./pages/Distribution/Isrc/index.js";
import { ReleasePage } from "./pages/Distribution/Release/index.js";
import { ActivationPage } from "./pages/Activation/index.js";
import { EulaProvider, useEula } from "./hooks/useEula.js";
import { EulaModal } from "./components/common/EulaModal.js";
import { ACTIVATION_ROUTE, LICENSE_STATUS_LABEL_ZH, WEB_LICENSE_TRIAL_DAYS } from "./constants/license.js";
import { AlertTriangle, BadgeCheck, Loader2, MessageCircle, ShieldAlert } from "lucide-react";
import { cn } from "./lib/utils.js";

class RouteErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: string | null; errorAt: number }> {
  override state = { error: null as string | null, errorAt: 0 };
  static getDerivedStateFromError(error: any): Partial<RouteErrorBoundary["state"]> {
    return { error: error?.message ?? String(error), errorAt: Date.now() };
  }
  override componentDidCatch(error: any, info: any): void {
    console.error("[RouteErrorBoundary]", error, info);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="panel p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border" style={{ borderColor: "var(--accent)", color: "var(--accent)", backgroundColor: "var(--accent-weak)" }}>
              ⚠
            </div>
            <div>
              <div className="label-mono" style={{ color: "var(--fg-muted)" }}>RENDER ERROR · 渲染异常</div>
              <div className="text-lg font-medium mt-0.5" style={{ color: "var(--fg-primary)" }}>页面渲染出现异常</div>
            </div>
          </div>
          <pre className="mt-6 rounded-md border p-4 text-xs whitespace-pre-wrap font-mono" style={{ borderColor: "var(--border-primary)", backgroundColor: "var(--bg-tertiary)", color: "var(--fg-secondary)" }}>
{this.state.error}
          </pre>
          <div className="mt-6 flex gap-3">
            <button onClick={() => this.setState({ error: null, errorAt: 0 })} className="btn-primary">重试渲染</button>
            <button onClick={() => location.reload()} className="btn-ghost">刷新整页</button>
          </div>
        </div>
      </div>
    );
  }
}

function LicenseBanner(): React.ReactElement | null {
  const { info, loading } = useLicense();
  const nav = useNavigate();
  const { t } = useTranslation("common");
  if (loading || !info) return null;
  const { status, trial_days_left: days } = info;
  if (status === "activated") return null;

  const expired = status === "expired" || status === "invalid";
  return (
    <div
      className="relative z-[80] w-full border-b px-6 py-2.5 flex flex-wrap items-center gap-3 text-sm"
      style={{
        borderColor: expired ? "rgba(239,68,68,0.5)" : "var(--border-accent)",
        backgroundColor: expired ? "rgba(239,68,68,0.09)" : "var(--accent-weak)",
      }}
    >
      <div className="inline-flex items-center gap-2" style={{ color: expired ? "#ef4444" : "var(--accent)" }}>
        {expired ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
        <span className="font-mono text-[10px] uppercase tracking-[0.2em]">{expired ? "LICENSE EXPIRED" : "TRIAL MODE"}</span>
      </div>
      <div style={{ color: "var(--fg-primary)" }}>
        {expired
          ? t("status.expired") + "。请加入官方微信社群领取永久免费激活码，或直接进入【激活】页面完成激活。"
          : t("status.trial") + `：剩余 ${days}/${WEB_LICENSE_TRIAL_DAYS} 天。支持全部 DSP 功能；加入官方微信社群即可免费领取永久激活码。`}
      </div>
      <div className="flex-1" />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => nav(ACTIVATION_ROUTE)} className={cn(expired ? "btn btn-primary" : "btn btn-secondary")} style={expired ? { backgroundColor: "#ef4444", borderColor: "#ef4444", color: "#fff" } : undefined}>
          {expired ? <BadgeCheck size={14} /> : <MessageCircle size={14} />}
          {expired ? t("btn.activate") : "获取永久免费激活码"}
        </button>
        {!expired && (
          <span className="chip chip-accent">{LICENSE_STATUS_LABEL_ZH.trial} · 剩 {days} 天</span>
        )}
        {expired && info.status === "invalid" ? (
          <span className="chip" style={{ borderColor: "#ef4444", color: "#ef4444" }}>授权无效：{info.error ?? "UNKNOWN"}</span>
        ) : null}
      </div>
    </div>
  );
}

function LicenseGateRedirect(): null {
  const { info, loading } = useLicense();
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => {
    if (loading || !info) return;
    if (info.status === "expired" || info.status === "invalid") {
      if (loc.pathname !== ACTIVATION_ROUTE && loc.pathname !== "/settings" && loc.pathname !== "/distribution/release") {
        void nav(ACTIVATION_ROUTE, { replace: true });
      }
    }
  }, [loading, info, loc.pathname, nav]);
  return null;
}

function WorkspaceRoot(): React.ReactElement {
  const { accepted } = useEula();
  return (
    <I18nProvider>
      <div className="flex h-screen w-full flex-col overflow-hidden" style={{ backgroundColor: "var(--bg-primary)" }}>
        <LicenseBanner />
        <LicenseGateRedirect />
        <div className="flex min-h-0 flex-1">
          <AppLayout>
            <div style={{ opacity: accepted ? 1 : 0, pointerEvents: accepted ? "auto" : "none", minHeight: "100%", width: "100%" }}>
              <RouteErrorBoundary>
                <Routes>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path={ACTIVATION_ROUTE} element={<ActivationPage />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/mastering/create" element={<MasteringCreatePage />} />
                  <Route path="/mastering/tasks" element={<MasteringListPage />} />
                  <Route path="/mastering/tasks/:taskId" element={<TaskDetailPage module="smart_mastering" />} />
                  <Route path="/aerotone/create" element={<MasteringCreatePage aerotone />} />
                  <Route path="/stem/create" element={<StemCreatePage />} />
                  <Route path="/lyrics/create" element={<LyricsCreatePage />} />
                  <Route path="/tasks/:taskId" element={<TaskDetailPage module={null as any} />} />
                  <Route path="/distribution/isrc" element={<IsrcPage />} />
                  <Route path="/distribution/release" element={<ReleasePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </RouteErrorBoundary>
            </div>
            <EulaModal allowDismiss={false} />
          </AppLayout>
        </div>
      </div>
    </I18nProvider>
  );
}

export default function App(): React.ReactElement {
  void Loader2;
  return (
    <EulaProvider>
      <ThemeProvider>
        <ApiKeyProvider>
          <SettingsProvider>
            <LicenseProvider>
              <ToastProvider>
                <WorkspaceRoot />
              </ToastProvider>
            </LicenseProvider>
          </SettingsProvider>
        </ApiKeyProvider>
      </ThemeProvider>
    </EulaProvider>
  );
}
