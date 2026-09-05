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

export default function App(): React.ReactElement {
  return (
    <ThemeProvider>
      <ApiKeyProvider>
        <SettingsProvider>
          <ToastProvider>
            <AppLayout>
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
            </AppLayout>
          </ToastProvider>
        </SettingsProvider>
      </ApiKeyProvider>
    </ThemeProvider>
  );
}
