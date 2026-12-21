import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.jsx';
import { SocketProvider } from './context/SocketContext.jsx';
import { ToastProvider } from './components/common/ToastProvider.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { AppLayout } from './components/layout/AppLayout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { RegisterPage } from './pages/RegisterPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { IntegrationsPage } from './pages/IntegrationsPage.jsx';
import { IntegrationDetailPage } from './pages/IntegrationDetailPage.jsx';
import { EventsPage } from './pages/EventsPage.jsx';
import { EventDetailPage } from './pages/EventDetailPage.jsx';
import { DeliveriesPage } from './pages/DeliveriesPage.jsx';
import { AiAssistantPage } from './pages/AiAssistantPage.jsx';
import { AuditLogsPage } from './pages/AuditLogsPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <SocketProvider>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                <Route element={<ProtectedRoute />}>
                  <Route element={<AppLayout />}>
                    <Route path="/" element={<OverviewPage />} />
                    <Route path="/integrations" element={<IntegrationsPage />} />
                    <Route path="/integrations/:id" element={<IntegrationDetailPage />} />
                    <Route path="/events" element={<EventsPage />} />
                    <Route path="/events/:id" element={<EventDetailPage />} />
                    <Route path="/deliveries" element={<DeliveriesPage />} />
                    <Route path="/ai-assistant" element={<AiAssistantPage />} />
                    <Route path="/audit-logs" element={<AuditLogsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </SocketProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
