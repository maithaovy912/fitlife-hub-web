import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import { AuthProvider } from './contexts/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import DashboardPage from './pages/DashboardPage';
import BranchPage from './pages/branches/BranchPage';
import StaffPage from './pages/staff/StaffPage';
import PayrollPage from './pages/payroll/PayrollPage';
import PtBookingsPage from './pages/pt/PtBookingsPage';
import PtSessionsPage from './pages/pt/PtSessionsPage';
import InventoryPage from './pages/inventory/InventoryPage';
import PosPage from './pages/pos/PosPage';
import InvoicesPage from './pages/invoices/InvoicesPage';
import OperationsReportPage from './pages/reports/OperationsReportPage';
import AnalyticsReportPage from './pages/reports/AnalyticsReportPage';
import KioskPage from './pages/kiosk/KioskPage';
import LiveOccupancyPage from './pages/kiosk/LiveOccupancyPage';
import PackagesPage from './pages/packages/PackagesPage';
import SubscriptionsPage from './pages/subscriptions/SubscriptionsPage';
import MemberListPage from './pages/members/MemberListPage';
import MemberFormPage from './pages/members/MemberFormPage';
import MemberDetailsPage from './pages/members/MemberDetailsPage';
import { ACCESS } from './constants/roles';

const THEME_CONFIG = {
  token: {
    colorPrimary: '#376c9b',
    colorInfo: '#376c9b',
    colorText: '#193952',
    colorTextHeading: '#16354a',
    colorTextSecondary: '#536e80',
    colorBorder: '#cbdbe6',
    fontSize: 16,
    fontSizeSM: 13,
    fontSizeLG: 17,
    fontSizeHeading1: 38,
    fontSizeHeading2: 30,
    fontSizeHeading3: 24,
    fontSizeHeading4: 20,
    fontSizeHeading5: 16,
    fontWeightStrong: 750,
    colorSuccess: '#0D9488',
    colorWarning: '#D97706',
    colorBgLayout: '#f1f7fb',
    colorBorderSecondary: '#dce8ef',
    borderRadius: 10,
    fontFamily: "Nunito, 'Segoe UI', Roboto, sans-serif",
  },
  components: {
    Card: {
      headerFontSize: 16,
      headerFontSizeSM: 14,
      borderRadiusLG: 16,
    },
    Table: {
      headerBg: '#f4f9fc',
      headerColor: '#405d70',
      borderColor: '#dce8ef',
      rowHoverBg: '#f3f9fd',
    },
    Button: {
      borderRadius: 10,
    },
    Input: {
      borderRadius: 10,
    },
  },
};

export default function App() {
  return (
    <ConfigProvider theme={THEME_CONFIG}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/kiosk/checkin"
              element={
                <PrivateRoute roles={ACCESS.kiosk}>
                  <KioskPage />
                </PrivateRoute>
              }
            />

            <Route
              path="/"
              element={
                <PrivateRoute>
                  <AppLayout />
                </PrivateRoute>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />

              <Route path="dashboard" element={<DashboardPage />} />

              <Route
                path="branches"
                element={
                  <PrivateRoute roles={ACCESS.branches}>
                    <BranchPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="staff/:id?"
                element={
                  <PrivateRoute roles={ACCESS.staff}>
                    <StaffPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="payroll"
                element={
                  <PrivateRoute roles={ACCESS.payroll}>
                    <PayrollPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="members"
                element={
                  <PrivateRoute roles={ACCESS.memberRead}>
                    <MemberListPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="members/new"
                element={
                  <PrivateRoute roles={ACCESS.memberWrite}>
                    <MemberFormPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="members/:id/edit"
                element={
                  <PrivateRoute roles={ACCESS.memberWrite}>
                    <MemberFormPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="members/:id"
                element={
                  <PrivateRoute roles={ACCESS.memberRead}>
                    <MemberDetailsPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="packages"
                element={
                  <PrivateRoute roles={ACCESS.packages}>
                    <PackagesPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="subscriptions"
                element={
                  <PrivateRoute roles={ACCESS.packages}>
                    <SubscriptionsPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="pt-bookings"
                element={
                  <PrivateRoute roles={ACCESS.pt}>
                    <PtBookingsPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="pt-sessions"
                element={
                  <PrivateRoute roles={ACCESS.pt}>
                    <PtSessionsPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="live-occupancy"
                element={
                  <PrivateRoute roles={ACCESS.kiosk}>
                    <LiveOccupancyPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="inventory"
                element={
                  <PrivateRoute roles={ACCESS.inventory}>
                    <InventoryPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="pos"
                element={
                  <PrivateRoute roles={ACCESS.pos}>
                    <PosPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="invoices"
                element={
                  <PrivateRoute roles={ACCESS.invoices}>
                    <InvoicesPage />
                  </PrivateRoute>
                }
              />

              <Route
                path="reports/operations"
                element={
                  <PrivateRoute roles={ACCESS.reports}>
                    <OperationsReportPage />
                  </PrivateRoute>
                }
              />
              <Route
                path="reports/analytics"
                element={
                  <PrivateRoute roles={ACCESS.reports}>
                    <AnalyticsReportPage />
                  </PrivateRoute>
                }
              />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ConfigProvider>
  );
}
