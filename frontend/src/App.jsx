import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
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
import PackagesPage from './pages/packages/PackagesPage';
import SubscriptionsPage from './pages/subscriptions/SubscriptionsPage';
import PlaceholderPage from './pages/PlaceholderPage';
import MemberListPage from './pages/members/MemberListPage';
import MemberFormPage from './pages/members/MemberFormPage';
import MemberDetailsPage from './pages/members/MemberDetailsPage';
import { ACCESS, ROLE, hasAnyRole } from './constants/roles';

function Screen({ roles, ...props }) {
  return (
    <PrivateRoute roles={roles}>
      <PlaceholderPage {...props} />
    </PrivateRoute>
  );
}

function OperationsReport() {
  return (
    <PrivateRoute roles={ACCESS.reports}>
      <OperationsReportPage />
    </PrivateRoute>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            path="/kiosk/checkin"
            element={
              <Screen roles={ACCESS.kiosk}
                screenCode="SCR-51"
                title="Kiosk Check-in / Check-out"
                functions="F21, F22"
              />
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

            <Route path="branches" element={
              <PrivateRoute roles={ACCESS.branches}><BranchPage /></PrivateRoute>
            } />

            <Route path="staff/:id?" element={
              <PrivateRoute roles={ACCESS.staff}><StaffPage /></PrivateRoute>
            } />

            <Route path="payroll" element={
              <PrivateRoute roles={ACCESS.payroll}><PayrollPage /></PrivateRoute>
            } />

            <Route path="members" element={
              <PrivateRoute roles={ACCESS.memberRead}><MemberListPage /></PrivateRoute>
            } />
            <Route path="members/new" element={
              <PrivateRoute roles={ACCESS.memberWrite}><MemberFormPage /></PrivateRoute>
            } />
            <Route path="members/:id/edit" element={
              <PrivateRoute roles={ACCESS.memberWrite}><MemberFormPage /></PrivateRoute>
            } />
            <Route path="members/:id" element={
              <PrivateRoute roles={ACCESS.memberRead}><MemberDetailsPage /></PrivateRoute>
            } />

            <Route path="packages" element={
              <PrivateRoute roles={ACCESS.packages}><PackagesPage /></PrivateRoute>
            } />
            <Route path="subscriptions" element={
              <PrivateRoute roles={ACCESS.packages}><SubscriptionsPage /></PrivateRoute>
            } />

            <Route path="pt-bookings" element={
              <PrivateRoute roles={ACCESS.pt}><PtBookingsPage /></PrivateRoute>
            } />
            <Route path="pt-sessions" element={
              <PrivateRoute roles={ACCESS.pt}><PtSessionsPage /></PrivateRoute>
            } />

            <Route path="live-occupancy" element={
              <Screen roles={ACCESS.kiosk}
                screenCode="SCR-52" title="Giám sát Khách đang có mặt" functions="F25" />
            } />

            <Route path="inventory" element={
              <PrivateRoute roles={ACCESS.inventory}><InventoryPage /></PrivateRoute>
            } />
            <Route path="pos" element={
              <PrivateRoute roles={ACCESS.pos}><PosPage /></PrivateRoute>
            } />
            <Route path="invoices" element={
              <PrivateRoute roles={ACCESS.invoices}><InvoicesPage /></PrivateRoute>
            } />

            <Route path="reports/operations" element={<OperationsReport />} />
            <Route path="reports/analytics" element={
              <PrivateRoute roles={ACCESS.reports}><AnalyticsReportPage /></PrivateRoute>
            } />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
