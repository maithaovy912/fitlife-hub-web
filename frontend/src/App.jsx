import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import PlaceholderPage from './pages/PlaceholderPage';
import OperationsReportPage from './pages/reports/OperationsReportPage';
import AnalyticsReportPage from './pages/reports/AnalyticsReportPage';
import { ACCESS, hasAnyRole } from './constants/roles';

function Screen({ roles, ...props }) {
  return (
    <PrivateRoute roles={roles}>
      <PlaceholderPage {...props} />
    </PrivateRoute>
  );
}

function MemberDetails() {
  const { user } = useAuth();
  return (
    <Screen roles={ACCESS.memberRead} screenCode="SCR-22" title="Chi tiết Hồ sơ Hội viên"
      functions={hasAnyRole(user, ACCESS.memberWrite) ? 'F08, F10' : 'F10'} />
  );
}

function OperationsReport() {
  return (
    <PrivateRoute roles={ACCESS.reports}>
      <OperationsReportPage />
    </PrivateRoute>
  );
}

function AnalyticsReport() {
  return (
    <PrivateRoute roles={ACCESS.reports}>
      <AnalyticsReportPage />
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

            <Route path="dashboard" element={
              <Screen roles={ACCESS.dashboard} screenCode="SCR-00" title="Trang Tổng Quan" functions="F01" />
            } />

            <Route path="branches" element={
              <Screen roles={ACCESS.branches}
                screenCode="SCR-11" title="Quản lý Chi nhánh & Cửa kiểm soát" functions="F02" />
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
              <Screen roles={ACCESS.memberRead}
                screenCode="SCR-21" title="Tìm kiếm & Danh sách Hội viên" functions="F09" />
            } />
            <Route path="members/new" element={
              <Screen roles={ACCESS.memberWrite}
                screenCode="SCR-22" title="Đăng ký Hội viên mới" functions="F07" />
            } />
            <Route path="members/:id" element={<MemberDetails />} />

            <Route path="packages" element={
              <Screen roles={ACCESS.packages}
                screenCode="SCR-31" title="Danh mục Gói dịch vụ" functions="F12" />
            } />
            <Route path="subscriptions" element={
              <Screen roles={ACCESS.packages}
                screenCode="SCR-32" title="Tra cứu Trạng thái & Hạn Gói" functions="F13, F14, F15" />
            } />

            <Route path="pt-bookings" element={
              <Screen roles={ACCESS.pt}
                screenCode="SCR-41" title="Lịch trống HLV & Đặt/Hủy Lịch PT" functions="F16, F17, F18" />
            } />
            <Route path="pt-sessions" element={
              <Screen roles={ACCESS.pt}
                screenCode="SCR-42" title="Xác nhận Hoàn thành & Đánh giá PT" functions="F19, F20" />
            } />

            <Route path="live-occupancy" element={
              <Screen roles={ACCESS.kiosk}
                screenCode="SCR-52" title="Giám sát Khách đang có mặt" functions="F25" />
            } />

            <Route path="inventory" element={
              <Screen roles={ACCESS.inventory}
                screenCode="SCR-61" title="Danh mục Sản phẩm & Tồn kho" functions="F26, F39" />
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
            <Route path="reports/analytics" element={<AnalyticsReport />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
