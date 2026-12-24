import { Layout, Menu, Button, Tag, Space, Typography } from 'antd';
import {
  DashboardOutlined, BankOutlined, TeamOutlined, DollarOutlined,
  UserOutlined, AppstoreOutlined, CalendarOutlined, ScanOutlined,
  ShoppingCartOutlined, FileTextOutlined, BarChartOutlined, LogoutOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../constants/roles';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const MENU_ITEMS = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan', roles: ACCESS.dashboard },
  { key: '/branches', icon: <BankOutlined />, label: 'Chi nhánh & Cửa', roles: ACCESS.branches },
  { key: '/staff', icon: <TeamOutlined />, label: 'Nhân sự & Công tác', roles: ACCESS.staff },
  { key: '/payroll', icon: <DollarOutlined />, label: 'Lương & Hoa hồng', roles: ACCESS.payroll },
  { key: '/members', icon: <UserOutlined />, label: 'Hội viên', roles: ACCESS.memberRead },
  { key: '/packages', icon: <AppstoreOutlined />, label: 'Danh mục gói', roles: ACCESS.packages },
  { key: '/subscriptions', icon: <AppstoreOutlined />, label: 'Đăng ký gói', roles: ACCESS.packages },
  { key: '/pt-bookings', icon: <CalendarOutlined />, label: 'Đặt lịch PT', roles: ACCESS.pt },
  { key: '/pt-sessions', icon: <CalendarOutlined />, label: 'Buổi tập & Đánh giá', roles: ACCESS.pt },
  { key: '/kiosk/checkin', icon: <ScanOutlined />, label: 'Kiosk Check-in', roles: ACCESS.kiosk },
  { key: '/live-occupancy', icon: <ScanOutlined />, label: 'Khách đang có mặt', roles: ACCESS.kiosk },
  { key: '/inventory', icon: <ShoppingCartOutlined />, label: 'Sản phẩm & Kho', roles: ACCESS.inventory },
  { key: '/pos', icon: <ShoppingCartOutlined />, label: 'Bán hàng POS', roles: ACCESS.pos },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Hóa đơn', roles: ACCESS.invoices },
  { key: '/reports/operations', icon: <BarChartOutlined />, label: 'Báo cáo Vận hành', roles: ACCESS.reports },
  { key: '/reports/analytics', icon: <BarChartOutlined />, label: 'Báo cáo Phân tích', roles: ACCESS.reports },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const visibleMenu = MENU_ITEMS.filter(item => hasAnyRole(user, item.roles));

  // Giữ highlight menu cha ở các route con như /members/new hoặc /staff/123.
  const selectedItem = [...visibleMenu]
    .filter(item => location.pathname === item.key || location.pathname.startsWith(`${item.key}/`))
    .sort((a, b) => b.key.length - a.key.length)[0];

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={250} theme="dark" collapsible breakpoint="lg" collapsedWidth={0}>
        <div style={{
          padding: '16px', color: '#fff', fontWeight: 'bold', fontSize: 16,
          textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)',
        }}>
          FITLIFE HUB
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={selectedItem ? [selectedItem.key] : []}
          items={visibleMenu.map(({ key, icon, label }) => ({ key, icon, label }))}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>

      <Layout>
        <Header style={{
          background: '#fff', height: 'auto', minHeight: 64, lineHeight: 1.5, padding: '12px 16px', display: 'flex',
          justifyContent: 'space-between', alignItems: 'center',
          borderBottom: '1px solid #f0f0f0',
        }}>
          <Text className="portal-title" strong style={{ fontSize: 16 }}>Cổng vận hành</Text>
          <Space wrap>
            <Tag color="blue">{user.chucVu}</Tag>
            {user?.maCN && <Tag color="green">{user.maCN}</Tag>}
            <Text>{user?.hoTen ?? user?.HoTen ?? user.maNV}</Text>
            <Button icon={<LogoutOutlined />} onClick={handleLogout} size="small">
              Đăng xuất
            </Button>
          </Space>
        </Header>

        <Content className="portal-content">
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
