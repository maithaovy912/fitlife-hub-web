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
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan (SCR-00)', roles: ACCESS.dashboard },
  { key: '/branches', icon: <BankOutlined />, label: 'Chi nhánh & Cửa (SCR-11)', roles: ACCESS.branches },
  { key: '/staff', icon: <TeamOutlined />, label: 'Nhân sự & Công tác (SCR-12)', roles: ACCESS.staff },
  { key: '/payroll', icon: <DollarOutlined />, label: 'Lương & Hoa hồng (SCR-13)', roles: ACCESS.payroll },
  { key: '/members', icon: <UserOutlined />, label: 'Hội viên (SCR-21)', roles: ACCESS.memberRead },
  { key: '/packages', icon: <AppstoreOutlined />, label: 'Danh mục Gói (SCR-31)', roles: ACCESS.packages },
  { key: '/subscriptions', icon: <AppstoreOutlined />, label: 'Tra cứu Gói HV (SCR-32)', roles: ACCESS.packages },
  { key: '/pt-bookings', icon: <CalendarOutlined />, label: 'Đặt lịch PT (SCR-41)', roles: ACCESS.pt },
  { key: '/pt-sessions', icon: <CalendarOutlined />, label: 'Buổi tập & Đánh giá (SCR-42)', roles: ACCESS.pt },
  { key: '/kiosk/checkin', icon: <ScanOutlined />, label: 'Kiosk Check-in (SCR-51)', roles: ACCESS.kiosk },
  { key: '/live-occupancy', icon: <ScanOutlined />, label: 'Giám sát Có mặt (SCR-52)', roles: ACCESS.kiosk },
  { key: '/inventory', icon: <ShoppingCartOutlined />, label: 'Sản phẩm & Kho (SCR-61)', roles: ACCESS.inventory },
  { key: '/pos', icon: <ShoppingCartOutlined />, label: 'Bán hàng POS (SCR-62)', roles: ACCESS.pos },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Hóa đơn (SCR-63)', roles: ACCESS.invoices },
  { key: '/reports/operations', icon: <BarChartOutlined />, label: 'Báo cáo Vận hành (SCR-71)', roles: ACCESS.reports },
  { key: '/reports/analytics', icon: <BarChartOutlined />, label: 'Báo cáo Phân tích (SCR-72)', roles: ACCESS.reports },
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
      <Sider width={250} theme="dark" collapsible>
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
          background: '#fff', padding: '0 24px', display: 'flex',
          justifyContent: 'space-between', alignItems: 'center',
          borderBottom: '1px solid #f0f0f0',
        }}>
          <Text strong style={{ fontSize: 16 }}>Operations Portal</Text>
          <Space>
            <Tag color="blue">{user.chucVu}</Tag>
            {user?.maCN && <Tag color="green">CN: {user.maCN}</Tag>}
            <Text>{user?.hoTen ?? user?.HoTen ?? user.maNV}</Text>
            <Button icon={<LogoutOutlined />} onClick={handleLogout} size="small">
              Đăng xuất
            </Button>
          </Space>
        </Header>

        <Content style={{ margin: 20, padding: 24, background: '#fff', borderRadius: 8 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
