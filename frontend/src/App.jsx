import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import PrivateRoute from './components/PrivateRoute';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/auth/LoginPage';
import PlaceholderPage from './pages/PlaceholderPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          {/* Kiosk toàn màn hình SCR-51 */}
          <Route path="/kiosk/checkin" element={<PlaceholderPage screenCode="SCR-51" title="Kiosk Check-in / Check-out" functions="F21, F22" />} />

          {/* Các màn hình trong AppLayout */}
          <Route
            path="/"
            element={
              <PrivateRoute>
                <AppLayout />
              </PrivateRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<PlaceholderPage screenCode="SCR-00" title="Trang Tổng Quan" functions="F01" />} />
            <Route path="branches" element={<PlaceholderPage screenCode="SCR-11" title="Quản lý Chi nhánh & Cửa kiểm soát" functions="F02" />} />
            <Route path="staff" element={<PlaceholderPage screenCode="SCR-12" title="Hồ sơ Nhân viên & Điều chuyển" functions="F03, F04, F05" />} />
            <Route path="staff/:id" element={<PlaceholderPage screenCode="SCR-12" title="Chi tiết Nhân viên & Lịch sử công tác" functions="F03, F04, F05" />} />
            <Route path="payroll" element={<PlaceholderPage screenCode="SCR-13" title="Bảng lương tháng & Hoa hồng HLV" functions="F03, F06" />} />
            <Route path="members" element={<PlaceholderPage screenCode="SCR-21" title="Tìm kiếm & Danh sách Hội viên" functions="F09" />} />
            <Route path="members/new" element={<PlaceholderPage screenCode="SCR-22" title="Đăng ký Hội viên mới" functions="F07" />} />
            <Route path="members/:id" element={<PlaceholderPage screenCode="SCR-22" title="Chi tiết Hồ sơ Hội viên" functions="F08, F10" />} />
            <Route path="packages" element={<PlaceholderPage screenCode="SCR-31" title="Danh mục Gói dịch vụ" functions="F12" />} />
            <Route path="subscriptions" element={<PlaceholderPage screenCode="SCR-32" title="Tra cứu Trạng thái & Hạn Gói" functions="F13, F14, F15" />} />
            <Route path="pt-bookings" element={<PlaceholderPage screenCode="SCR-41" title="Lịch trống HLV & Đặt/Hủy Lịch PT" functions="F16, F17, F18" />} />
            <Route path="pt-sessions" element={<PlaceholderPage screenCode="SCR-42" title="Xác nhận Hoàn thành & Đánh giá PT" functions="F19, F20" />} />
            <Route path="live-occupancy" element={<PlaceholderPage screenCode="SCR-52" title="Giám sát Khách đang có mặt" functions="F25" />} />
            <Route path="inventory" element={<PlaceholderPage screenCode="SCR-61" title="Danh mục Sản phẩm & Tồn kho" functions="F26, F39" />} />
            <Route path="pos" element={<PlaceholderPage screenCode="SCR-62" title="Lập Hóa đơn & Thanh toán (POS)" functions="F27, F28" />} />
            <Route path="invoices" element={<PlaceholderPage screenCode="SCR-63" title="Tra cứu, In lại & Hủy Hóa đơn" functions="F29, UC-HD-05" />} />
            <Route path="reports/operations" element={<PlaceholderPage screenCode="SCR-71" title="Báo cáo Doanh thu & Tỷ lệ Lấp đầy" functions="F30, F31, F32" />} />
            <Route path="reports/analytics" element={<PlaceholderPage screenCode="SCR-72" title="Top Gói/SP, Cảnh báo Kho & Hiệu suất HLV" functions="F33, F34, F35" />} />
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}