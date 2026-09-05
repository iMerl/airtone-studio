import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext.js";
import { SettingsProvider } from "./contexts/SettingsContext.js";
import { ApiKeyProvider } from "./contexts/ApiKeyContext.js";
import { ToastProvider } from "./components/ui/toast.js";
import { AppLayout } from "./components/layout/AppLayout.js";
import { DashboardPage } from "./pages/Dashboard/index.js";
import { MasteringCreatePage } from "./pages/Mastering/Create/index.js";
import { StemCreatePage } from "./pages/Stem/Create/index.js";
import { MasteringListPage } from "./pages/Mastering/List/index.js";
import { TaskDetailPage } from "./pages/Tasks/Detail/index.js";
import { SettingsPage } from "./pages/Settings/index.js";
import { NotFoundPage } from "./pages/NotFound/index.js";
import { IsrcPage } from "./pages/Distribution/Isrc/index.js";
import { ReleasePage } from "./pages/Distribution/Release/index.js";
import { EulaProvider, useEula } from "./hooks/useEula.js";
import { EulaModal } from "./components/common/EulaModal.js";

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
            <button
              onClick={() => this.setState({ error: null, errorAt: 0 })}
              className="btn-primary"
            >重试渲染</button>
            <button
              onClick={() => location.reload()}
              className="btn-ghost"
            >刷新整页</button>
          </div>
        </div>
      </div>
    );
  }
}

function WorkspaceRoot(): React.ReactElement {
  const { accepted } = useEula();
  return (
    <AppLayout>
      <div style={{ opacity: accepted ? 1 : 0, pointerEvents: accepted ? "auto" : "none" }}>
        <RouteErrorBoundary>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/mastering/create" element={<MasteringCreatePage />} />
            <Route path="/mastering/tasks" element={<MasteringListPage />} />
            <Route path="/mastering/tasks/:taskId" element={<TaskDetailPage module="smart_mastering" />} />
            <Route path="/aerotone/create" element={<MasteringCreatePage aerotone />} />
            <Route path="/stem/create" element={<StemCreatePage />} />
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
  );
}

export default function App(): React.ReactElement {
  return (
    <EulaProvider>
      <ThemeProvider>
        <ApiKeyProvider>
          <SettingsProvider>
            <ToastProvider>
              <WorkspaceRoot />
            </ToastProvider>
          </SettingsProvider>
        </ApiKeyProvider>
      </ThemeProvider>
    </EulaProvider>
  );
}
