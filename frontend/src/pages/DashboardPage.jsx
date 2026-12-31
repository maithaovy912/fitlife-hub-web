import { Col, Row } from 'antd';
import {
  ArrowRightOutlined,
  BarChartOutlined,
  CalendarOutlined,
  FileTextOutlined,
  LineChartOutlined,
  ScanOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../constants/roles';

const shortcuts = [
  [
    '/members',
    ACCESS.memberRead,
    TeamOutlined,
    'Tra cứu hội viên',
    'Tìm theo SĐT, mã HV hoặc hạng thẻ',
    '#376c9b',
  ],
  [
    '/members/new',
    ACCESS.memberWrite,
    UserAddOutlined,
    'Đăng ký hội viên',
    'Tạo hồ sơ mới & cấp mã thẻ tập',
    '#376c9b',
  ],
  [
    '/pt-bookings',
    ACCESS.pt,
    CalendarOutlined,
    'Lịch hẹn PT',
    'Đặt lịch, hủy trước 24h & hoàn buổi',
    '#0D9488',
  ],
  [
    '/kiosk/checkin',
    ACCESS.kiosk,
    ScanOutlined,
    'Check-in / Check-out',
    'Quét cổng & kiểm soát lượt ra vào',
    '#0D9488',
  ],
  ['/pos', ACCESS.pos, ShoppingCartOutlined, 'Lập hóa đơn', 'Bán sản phẩm, gói tập & thanh toán', '#D97706'],
  [
    '/invoices',
    ACCESS.invoices,
    FileTextOutlined,
    'Tra cứu hóa đơn',
    'Thanh toán, xem chi tiết hoặc in lại',
    '#D97706',
  ],
  [
    '/reports/operations',
    ACCESS.reports,
    BarChartOutlined,
    'Báo cáo vận hành',
    'Doanh thu, khách hiện tại & khung giờ',
    '#4F46E5',
  ],
  [
    '/reports/analytics',
    ACCESS.reports,
    LineChartOutlined,
    'Báo cáo phân tích',
    'Bán chạy, tồn thấp & hiệu suất HLV',
    '#4F46E5',
  ],
];

export default function DashboardPage() {
  const { user } = useAuth();
  const visible = shortcuts.filter(([, roles]) => hasAnyRole(user, roles));
  const scopeLabel = user.maNV ? `Chi nhánh ${user.maCN}` : 'Toàn hệ thống';

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
      <div className="dashboard-hero morning-sky">
        <div className="morning-hills" aria-hidden="true" />
        <h1 className="page-title">Tổng quan · {scopeLabel}</h1>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: '#647082' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#0D9488' }} />
          <span>Phiên làm việc đang hoạt động</span>
        </div>
      </div>

      <Row gutter={[14, 14]}>
        <Col xs={24} sm={8}>
          <div className="dashboard-metric">
            <div className="dashboard-metric-label">Nhân sự đang đăng nhập</div>
            <div className="dashboard-metric-value">{user.hoTen}</div>
            <div style={{ fontSize: 13, color: '#647082', marginTop: 6 }}>
              {user.maNV ? `${user.chucVu} · ${user.maNV}` : 'Quản lý cấp cao'}
            </div>
          </div>
        </Col>
        <Col xs={24} sm={8}>
          <div className="dashboard-metric">
            <div className="dashboard-metric-label">Phạm vi công tác</div>
            <div className="dashboard-metric-value">{scopeLabel}</div>
            <div style={{ fontSize: 13, color: '#0D9488', marginTop: 6, fontWeight: 500 }}>
              Quyền dữ liệu đồng bộ theo phiên
            </div>
          </div>
        </Col>
        <Col xs={24} sm={8}>
          <div className="dashboard-metric">
            <div className="dashboard-metric-label">Lối tắt khả dụng</div>
            <div className="dashboard-metric-value">{visible.length} phân hệ</div>
            <div style={{ fontSize: 13, color: '#376c9b', marginTop: 6, fontWeight: 500 }}>
              Phân quyền theo {user.chucVu}
            </div>
          </div>
        </Col>
      </Row>

      <div>
        <h2 className="dashboard-shortcuts-heading">Thao tác nghiệp vụ</h2>
        <Row gutter={[8, 8]}>
          {visible.map(([path, , Icon, label, desc, color]) => (
            <Col key={path} xs={24} sm={12} lg={8}>
              <Link to={path} className="portal-shortcut-item">
                <Icon style={{ color, fontSize: 18, marginTop: 2, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                  >
                    <span className="portal-shortcut-title">{label}</span>
                    <ArrowRightOutlined className="portal-shortcut-arrow" />
                  </div>
                  <div style={{ fontSize: 13, color: '#647082', marginTop: 2 }}>{desc}</div>
                </div>
              </Link>
            </Col>
          ))}
        </Row>
      </div>
    </section>
  );
}
