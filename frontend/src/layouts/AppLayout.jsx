import { Layout, Menu, Button, Tag, Space, Typography } from 'antd';
import {
  DashboardOutlined, BankOutlined, TeamOutlined, DollarOutlined,
  UserOutlined, AppstoreOutlined, CalendarOutlined, ScanOutlined,
  ShoppingCartOutlined, FileTextOutlined, BarChartOutlined, LogoutOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { hasAnyRole, ROLE } from '../constants/roles';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;
const R = ROLE;

const MENU_ITEMS = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan (SCR-00)', roles: [] },
  { key: '/branches', icon: <BankOutlined />, label: 'Chi nhánh & Cửa (SCR-11)', roles: [R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/staff', icon: <TeamOutlined />, label: 'Nhân sự & Công tác (SCR-12)', roles: [R.EMPLOYEE, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/payroll', icon: <DollarOutlined />, label: 'Lương & Hoa hồng (SCR-13)', roles: [R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/members', icon: <UserOutlined />, label: 'Hội viên (SCR-21)', roles: [R.RECEPTIONIST, R.TRAINER, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/packages', icon: <AppstoreOutlined />, label: 'Danh mục Gói (SCR-31)', roles: [R.RECEPTIONIST, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/subscriptions', icon: <AppstoreOutlined />, label: 'Tra cứu Gói HV (SCR-32)', roles: [R.RECEPTIONIST, R.BRANCH_MANAGER] },
  { key: '/pt-bookings', icon: <CalendarOutlined />, label: 'Đặt lịch PT (SCR-41)', roles: [R.RECEPTIONIST, R.TRAINER, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/pt-sessions', icon: <CalendarOutlined />, label: 'Buổi tập & Đánh giá (SCR-42)', roles: [R.RECEPTIONIST, R.TRAINER, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  // Đây là lối mở kiosk. Sau khi bấm, giao diện chuyển sang full-screen và không còn sidebar.
  { key: '/kiosk/checkin', icon: <ScanOutlined />, label: 'Kiosk Check-in (SCR-51)', roles: [R.RECEPTIONIST, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/live-occupancy', icon: <ScanOutlined />, label: 'Giám sát Có mặt (SCR-52)', roles: [R.RECEPTIONIST, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/inventory', icon: <ShoppingCartOutlined />, label: 'Sản phẩm & Kho (SCR-61)', roles: [R.SALES, R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/pos', icon: <ShoppingCartOutlined />, label: 'Bán hàng POS (SCR-62)', roles: [R.SALES, R.RECEPTIONIST, R.BRANCH_MANAGER] },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Hóa đơn (SCR-63)', roles: [R.EMPLOYEE, R.BRANCH_MANAGER] },
  { key: '/reports/operations', icon: <BarChartOutlined />, label: 'Báo cáo Vận hành (SCR-71)', roles: [R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
  { key: '/reports/analytics', icon: <BarChartOutlined />, label: 'Báo cáo Phân tích (SCR-72)', roles: [R.BRANCH_MANAGER, R.CHAIN_MANAGER] },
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
            <Tag color="blue">{user?.chucVu ?? user?.ChucVu ?? 'Chưa rõ'}</Tag>
            {user?.maCN && <Tag color="green">CN: {user.maCN}</Tag>}
            <Text>{user?.hoTen ?? user?.HoTen ?? user?.maNV ?? user?.MaNV}</Text>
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
