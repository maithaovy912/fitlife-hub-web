import { Layout, Menu, Button, Tag, Space, Typography } from 'antd';
import {
  DashboardOutlined,
  BankOutlined,
  TeamOutlined,
  DollarOutlined,
  UserOutlined,
  AppstoreOutlined,
  CalendarOutlined,
  ScanOutlined,
  ShoppingCartOutlined,
  FileTextOutlined,
  BarChartOutlined,
  LogoutOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

// Danh mục menu & phân quyền theo Bảng 5 & 6 (M4_Web_Overview)
const MENU_ITEMS = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan (SCR-00)', roles: [] },
  { key: '/branches', icon: <BankOutlined />, label: 'Chi nhánh & Cửa (SCR-11)', roles: ['Quản lý cấp cao', 'Quản lý chi nhánh'] },
  { key: '/staff', icon: <TeamOutlined />, label: 'Nhân sự & Công tác (SCR-12)', roles: ['Quản lý chi nhánh', 'Quản lý cấp cao', 'Lễ tân', 'Nhân viên bán hàng', 'HLV'] },
  { key: '/payroll', icon: <DollarOutlined />, label: 'Lương & Hoa hồng (SCR-13)', roles: ['Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/members', icon: <UserOutlined />, label: 'Hội viên (SCR-21)', roles: ['Lễ tân', 'HLV', 'Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/packages', icon: <AppstoreOutlined />, label: 'Danh mục Gói (SCR-31)', roles: ['Quản lý cấp cao', 'Lễ tân', 'Quản lý chi nhánh'] },
  { key: '/subscriptions', icon: <AppstoreOutlined />, label: 'Tra cứu Gói HV (SCR-32)', roles: ['Lễ tân', 'Quản lý chi nhánh'] },
  { key: '/pt-bookings', icon: <CalendarOutlined />, label: 'Đặt lịch PT (SCR-41)', roles: ['Lễ tân', 'HLV', 'Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/pt-sessions', icon: <CalendarOutlined />, label: 'Buổi tập & Đánh giá (SCR-42)', roles: ['Lễ tân', 'HLV', 'Quản lý chi nhánh'] },
  { key: '/kiosk/checkin', icon: <ScanOutlined />, label: 'Kiosk Check-in (SCR-51)', roles: ['Lễ tân', 'Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/live-occupancy', icon: <ScanOutlined />, label: 'Giám sát Có mặt (SCR-52)', roles: ['Lễ tân', 'Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/inventory', icon: <ShoppingCartOutlined />, label: 'Sản phẩm & Kho (SCR-61)', roles: ['Quản lý cấp cao', 'Nhân viên bán hàng', 'Quản lý chi nhánh'] },
  { key: '/pos', icon: <ShoppingCartOutlined />, label: 'Bán hàng POS (SCR-62)', roles: ['Nhân viên bán hàng', 'Lễ tân', 'Quản lý chi nhánh'] },
  { key: '/invoices', icon: <FileTextOutlined />, label: 'Hóa đơn (SCR-63)', roles: ['Lễ tân', 'Nhân viên bán hàng', 'HLV', 'Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/reports/operations', icon: <BarChartOutlined />, label: 'Báo cáo Vận hành (SCR-71)', roles: ['Quản lý chi nhánh', 'Quản lý cấp cao'] },
  { key: '/reports/analytics', icon: <BarChartOutlined />, label: 'Báo cáo Phân tích (SCR-72)', roles: ['Quản lý chi nhánh', 'Quản lý cấp cao'] },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const visibleMenu = MENU_ITEMS.filter(
    (item) => item.roles.length === 0 || (user && item.roles.includes(user.chucVu))
  );

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider width={250} theme="dark" collapsible>
        <div style={{ padding: '16px', color: '#fff', fontWeight: 'bold', fontSize: 16, textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          FITLIFE HUB
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={visibleMenu.map(({ key, icon, label }) => ({ key, icon, label }))}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>

      <Layout>
        <Header style={{ background: '#fff', padding: '0 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f0f0f0' }}>
          <Text strong style={{ fontSize: 16 }}>Operations Portal</Text>
          <Space>
            <Tag color="blue">{user?.chucVu || 'Chưa rõ'}</Tag>
            {user?.maCN && <Tag color="green">CN: {user.maCN}</Tag>}
            <Text>{user?.hoTen || user?.maNV}</Text>
            <Button icon={<LogoutOutlined />} onClick={handleLogout} size="small">
              Đăng xuất
            </Button>
          </Space>
        </Header>

        <Content style={{ margin: '20px', padding: '24px', background: '#fff', borderRadius: 8 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}