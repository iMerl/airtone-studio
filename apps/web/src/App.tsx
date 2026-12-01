import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext.js";
import { SettingsProvider } from "./contexts/SettingsContext.js";
import { ApiKeyProvider } from "./contexts/ApiKeyContext.js";
import { LicenseProvider } from "./contexts/LicenseContext.js";
import { ToastProvider } from "./components/ui/toast.js";
import { I18nProvider } from "./i18n/I18nProvider.js";
import { AppLayout } from "./components/layout/AppLayout.js";
import { DashboardPage } from "./pages/Dashboard/index.js";
import { MasteringCreatePage } from "./pages/Mastering/Create/index.js";
import { StemCreatePage } from "./pages/Stem/Create/index.js";
import { LyricsCreatePage } from "./pages/Lyrics/Create/index.js";
import { ForensicsCreatePage } from "./pages/Forensics/Create/index.js";
import { ForensicsCleanupPage } from "./pages/Forensics/Cleanup/index.js";
import { ForensicsListPage } from "./pages/Forensics/List/index.js";
import { ForensicsDetailPage } from "./pages/Forensics/Detail/index.js";
import { MasteringListPage } from "./pages/Mastering/List/index.js";
import { TaskDetailPage } from "./pages/Tasks/Detail/index.js";
import { SettingsPage } from "./pages/Settings/index.js";
import { NotFoundPage } from "./pages/NotFound/index.js";
import { AccountPage } from "./pages/Distribution/Account/index.js";
import { QuotaPage } from "./pages/Distribution/Quota/index.js";
import { ReleasesPage } from "./pages/Distribution/Releases/index.js";
import { ReleaseDetailPage } from "./pages/Distribution/Releases/Detail.js";
import { EntitiesPage } from "./pages/Distribution/Entities/index.js";
import { RevenuePage } from "./pages/Distribution/Revenue/index.js";
import { ReleaseBuilderPage } from "./pages/Distribution/Release/Builder.js";
import { YouTubeWhitelistPage } from "./pages/Distribution/YouTubeWhitelist/index.js";
import { NotificationsPage } from "./pages/Distribution/Notifications/index.js";
import { DistributionProvider } from "./contexts/DistributionContext.js";
import { ActivationPage } from "./pages/Activation/index.js";
import { EulaProvider, useEula } from "./hooks/useEula.js";
import { EulaModal } from "./components/common/EulaModal.js";
import { UpdateChecker } from "./components/common/UpdateChecker.js";
import { ACTIVATION_ROUTE } from "./constants/license.js";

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

function WorkspaceRoot(): React.ReactElement {
  const { accepted } = useEula();
  return (
    <I18nProvider>
      <DistributionProvider>
        <div className="flex h-screen w-full flex-col overflow-hidden" style={{ backgroundColor: "var(--bg-primary)" }}>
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
                    <Route path="/forensics/create" element={<ForensicsCreatePage />} />
                    <Route path="/forensics/cleanup" element={<ForensicsCleanupPage />} />
                    <Route path="/forensics/tasks" element={<ForensicsListPage />} />
                    <Route path="/forensics/tasks/:taskId" element={<ForensicsDetailPage />} />
                    <Route path="/tasks/:taskId" element={<TaskDetailPage module={null as any} />} />
                    <Route path="/distribution/account" element={<AccountPage />} />
                    <Route path="/distribution/quota" element={<QuotaPage />} />
                    <Route path="/distribution/revenue" element={<RevenuePage />} />
                    <Route path="/distribution/youtube-whitelist" element={<YouTubeWhitelistPage />} />
                    <Route path="/distribution/notifications" element={<NotificationsPage />} />
                    <Route path="/distribution/entities" element={<EntitiesPage />} />
                    <Route path="/distribution/releases" element={<ReleasesPage />} />
                    <Route path="/distribution/releases/:id" element={<ReleaseDetailPage />} />
                    <Route path="/distribution/release/new" element={<ReleaseBuilderPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </RouteErrorBoundary>
              </div>
              <EulaModal allowDismiss={false} />
            </AppLayout>
          </div>
          <UpdateChecker />
        </div>
      </DistributionProvider>
    </I18nProvider>
  );
}

export default function App(): React.ReactElement {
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
