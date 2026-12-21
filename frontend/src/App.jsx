import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import DashboardPage from './pages/DashboardPage';
import BranchPage from './pages/branches/BranchPage';
import PtBookingsPage from './pages/pt/PtBookingsPage';
import PtSessionsPage from './pages/pt/PtSessionsPage';
import InventoryPage from './pages/inventory/InventoryPage';
import PlaceholderPage from './pages/PlaceholderPage';
import MemberListPage from './pages/members/MemberListPage';
import MemberFormPage from './pages/members/MemberFormPage';
import MemberDetailsPage from './pages/members/MemberDetailsPage';
import { ACCESS, ROLE } from './constants/roles';

function Screen({ roles, ...props }) {
  return (
    <PrivateRoute roles={roles}>
      <PlaceholderPage {...props} />
    </PrivateRoute>
  );
}

function OperationsReport() {
  const { user } = useAuth();
  return (
    <Screen roles={ACCESS.reports} screenCode="SCR-71" title="Báo cáo Doanh thu & Tỷ lệ Lấp đầy"
      functions={user.chucVu === ROLE.CHAIN_MANAGER ? 'F30, F31, F32' : 'F30, F32'} />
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

            <Route path="staff" element={
              <Screen roles={ACCESS.staff}
                screenCode="SCR-12" title="Hồ sơ Nhân viên & Điều chuyển" functions="F03, F04, F05" />
            } />
            <Route path="staff/:id" element={
              <Screen roles={ACCESS.staff}
                screenCode="SCR-12" title="Chi tiết Nhân viên & Lịch sử công tác" functions="F03, F04, F05" />
            } />

            <Route path="payroll" element={
              <Screen roles={ACCESS.payroll}
                screenCode="SCR-13" title="Bảng lương tháng & Hoa hồng HLV" functions="F03, F06" />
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
              <Screen roles={ACCESS.packages}
                screenCode="SCR-31" title="Danh mục Gói dịch vụ" functions="F12" />
            } />
            <Route path="subscriptions" element={
              <Screen roles={ACCESS.packages}
                screenCode="SCR-32" title="Tra cứu Trạng thái & Hạn Gói" functions="F13, F14, F15" />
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
              <Screen roles={ACCESS.pos}
                screenCode="SCR-62" title="Lập Hóa đơn & Thanh toán (POS)" functions="F27, F28" />
            } />
            <Route path="invoices" element={
              <Screen roles={ACCESS.invoices}
                screenCode="SCR-63" title="Tra cứu & In lại Hóa đơn" functions="F29" />
            } />

            <Route path="reports/operations" element={<OperationsReport />} />
            <Route path="reports/analytics" element={
              <Screen roles={ACCESS.reports}
                screenCode="SCR-72" title="Top Gói/SP, Cảnh báo Kho & Hiệu suất HLV" functions="F33, F34, F35" />
            } />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
