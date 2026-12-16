import { Card, Col, Row, Space, Typography } from 'antd';
import {
  ArrowRightOutlined, BarChartOutlined, CalendarOutlined, FileTextOutlined,
  LineChartOutlined, ScanOutlined, ShoppingCartOutlined, TeamOutlined, UserAddOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../constants/roles';

const shortcuts = [
  ['/members', ACCESS.memberRead, TeamOutlined, 'Tra cứu hội viên'],
  ['/members/new', ACCESS.memberWrite, UserAddOutlined, 'Đăng ký hội viên'],
  ['/pt-bookings', ACCESS.pt, CalendarOutlined, 'Lịch hẹn PT'],
  ['/kiosk/checkin', ACCESS.kiosk, ScanOutlined, 'Check-in / Check-out'],
  ['/pos', ACCESS.pos, ShoppingCartOutlined, 'Lập hóa đơn'],
  ['/invoices', ACCESS.invoices, FileTextOutlined, 'Tra cứu hóa đơn'],
  ['/reports/operations', ACCESS.reports, BarChartOutlined, 'Báo cáo vận hành'],
  ['/reports/analytics', ACCESS.reports, LineChartOutlined, 'Báo cáo phân tích'],
];

export default function DashboardPage() {
  const { user } = useAuth();
  const visible = shortcuts.filter(([, roles]) => hasAnyRole(user, roles));
  return (
    <section>
      <Typography.Title level={2} style={{ marginTop: 0 }}>Xin chào, {user.hoTen}</Typography.Title>
      <Typography.Text type="secondary">
        {user.maNV
          ? `${user.chucVu} · ${user.maNV} · Chi nhánh ${user.maCN}`
          : 'Quản lý cấp cao · Báo cáo toàn hệ thống'}
      </Typography.Text>
      <Typography.Title level={4}>Truy cập nhanh</Typography.Title>
      <Row gutter={[16, 16]}>
        {visible.map(([path, , Icon, label]) => (
          <Col key={path} xs={24} md={12} xl={8}>
            <Link to={path}>
              <Card hoverable>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Space size="middle">
                    <Icon style={{ color: '#1677ff', fontSize: 22 }} />
                    <Typography.Text strong>{label}</Typography.Text>
                  </Space>
                  <ArrowRightOutlined style={{ color: '#76869a' }} />
                </div>
              </Card>
            </Link>
          </Col>
        ))}
      </Row>
    </section>
  );
}
