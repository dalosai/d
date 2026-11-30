import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './layout/RequireAuth';
import { AppShell } from './layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { CursorListPage } from './pages/CursorListPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/certificates" replace />} />
        <Route
          path="/certificates"
          element={
            <CursorListPage
              path="/api/certificates"
              titleKey="certificates.title"
              leadKey="certificates.lead"
              emptyKey="certificates.empty"
              searchKey="certificates.search"
            />
          }
        />
        <Route path="/settings" element={<SettingsPage />} />
        <Route
          path="/journal"
          element={
            <CursorListPage
              path="/api/audit-events"
              titleKey="journal.title"
              leadKey="journal.lead"
              emptyKey="journal.empty"
              searchKey="journal.search"
            />
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/certificates" replace />} />
    </Routes>
  );
}
