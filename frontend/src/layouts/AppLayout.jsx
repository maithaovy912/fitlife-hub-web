import { useMemo, useState } from 'react';
import { Layout, Menu, Button, Select, Space, Typography } from 'antd';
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
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../constants/roles';

const { Header, Sider, Content } = Layout;
const { Text } = Typography;

const MENU_GROUPS = [
  {
    group: 'Tổng quan',
    items: [{ key: '/dashboard', icon: <DashboardOutlined />, label: 'Tổng quan', roles: ACCESS.dashboard }],
  },
  {
    group: 'Tổ chức & Nhân sự',
    items: [
      { key: '/branches', icon: <BankOutlined />, label: 'Chi nhánh & Cửa', roles: ACCESS.branches },
      { key: '/staff', icon: <TeamOutlined />, label: 'Nhân sự & Công tác', roles: ACCESS.staff },
      { key: '/payroll', icon: <DollarOutlined />, label: 'Lương & Hoa hồng', roles: ACCESS.payroll },
    ],
  },
  {
    group: 'Hội viên & Gói tập',
    items: [
      { key: '/members', icon: <UserOutlined />, label: 'Hội viên', roles: ACCESS.memberRead },
      { key: '/packages', icon: <AppstoreOutlined />, label: 'Danh mục gói', roles: ACCESS.packages },
      { key: '/subscriptions', icon: <AppstoreOutlined />, label: 'Đăng ký gói', roles: ACCESS.packages },
    ],
  },
  {
    group: 'PT & Check-in',
    items: [
      { key: '/pt-bookings', icon: <CalendarOutlined />, label: 'Đặt lịch PT', roles: ACCESS.pt },
      { key: '/pt-sessions', icon: <CalendarOutlined />, label: 'Buổi tập & Đánh giá', roles: ACCESS.pt },
      { key: '/kiosk/checkin', icon: <ScanOutlined />, label: 'Kiosk Check-in', roles: ACCESS.kiosk },
      { key: '/live-occupancy', icon: <ScanOutlined />, label: 'Khách đang có mặt', roles: ACCESS.kiosk },
    ],
  },
  {
    group: 'Kho & Bán hàng',
    items: [
      { key: '/inventory', icon: <ShoppingCartOutlined />, label: 'Sản phẩm & Kho', roles: ACCESS.inventory },
      { key: '/pos', icon: <ShoppingCartOutlined />, label: 'Bán hàng POS', roles: ACCESS.pos },
      { key: '/invoices', icon: <FileTextOutlined />, label: 'Hóa đơn', roles: ACCESS.invoices },
    ],
  },
  {
    group: 'Báo cáo',
    items: [
      {
        key: '/reports/operations',
        icon: <BarChartOutlined />,
        label: 'Báo cáo Vận hành',
        roles: ACCESS.reports,
      },
      {
        key: '/reports/analytics',
        icon: <BarChartOutlined />,
        label: 'Báo cáo Phân tích',
        roles: ACCESS.reports,
      },
    ],
  },
];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'FH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  const visibleGroups = useMemo(
    () =>
      MENU_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((item) => hasAnyRole(user, item.roles)),
      })).filter((g) => g.items.length > 0),
    [user],
  );

  const visibleMenu = useMemo(() => visibleGroups.flatMap((g) => g.items), [visibleGroups]);

  const antdMenuItems = useMemo(
    () =>
      collapsed
        ? visibleMenu.map(({ key, icon, label }) => ({ key, icon, label }))
        : visibleGroups.map((g) => ({
            type: 'group',
            key: `group-${g.group}`,
            label: g.group,
            children: g.items.map(({ key, icon, label }) => ({ key, icon, label })),
          })),
    [collapsed, visibleGroups, visibleMenu],
  );

  // Giữ highlight menu cha ở các route con như /members/new hoặc /staff/123.
  const selectedItem = [...visibleMenu]
    .filter((item) => location.pathname === item.key || location.pathname.startsWith(`${item.key}/`))
    .sort((a, b) => b.key.length - a.key.length)[0];

  const displayName = user?.hoTen ?? user?.HoTen ?? user?.maNV ?? 'Nhân sự';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <Layout className="portal-shell">
      <Sider
        className="portal-sider"
        width={256}
        collapsedWidth={72}
        theme="light"
        collapsible
        trigger={null}
        collapsed={collapsed}
        breakpoint="lg"
        onBreakpoint={(broken) => setCollapsed(broken)}
      >
        <div
          className="portal-sider-brand"
          style={{ justifyContent: collapsed ? 'center' : 'space-between' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div className="portal-brand-mark" aria-hidden="true" />
            {!collapsed && (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 850, fontSize: 24, letterSpacing: '-.055em', lineHeight: 1.2 }}>
                  FitLife Hub
                </div>
                <div style={{ fontSize: 12, color: '#7A8494' }}>Operations</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              className="portal-collapse-btn"
              onClick={() => setCollapsed(true)}
              aria-label="Thu gọn menu"
              title="Thu gọn menu"
            >
              <MenuFoldOutlined />
            </button>
          )}
        </div>

        <Menu
          className="portal-menu"
          theme="light"
          mode="inline"
          selectedKeys={selectedItem ? [selectedItem.key] : []}
          items={antdMenuItems}
          onClick={({ key }) => navigate(key)}
        />

        <div className="portal-sider-footer" style={{ justifyContent: collapsed ? 'center' : 'flex-start' }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#0D9488', flexShrink: 0 }} />
          {!collapsed && (
            <span
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}
            >
              {user?.maCN ? `Chi nhánh ${user.maCN}` : 'Toàn hệ thống'}
            </span>
          )}
        </div>
      </Sider>

      <Layout className="portal-workspace-wrap">
        <div className="portal-workspace">
          <Header className="portal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              {collapsed && (
                <button
                  type="button"
                  className="portal-collapse-btn"
                  style={{ background: '#e9f3fa' }}
                  onClick={() => setCollapsed(false)}
                  aria-label="Mở rộng menu"
                  title="Mở rộng menu"
                >
                  <MenuUnfoldOutlined />
                </button>
              )}
              <Text className="portal-title" strong style={{ fontSize: 15, color: '#193952' }}>
                {selectedItem?.label ?? 'Cổng vận hành'}
              </Text>
            </div>

            <div style={{ flex: 1, maxWidth: 280, display: 'flex', justifyContent: 'center' }}>
              <Select
                showSearch
                value={null}
                placeholder="Đi nhanh tới màn hình..."
                suffixIcon={<SearchOutlined style={{ color: '#8A94A6' }} />}
                optionFilterProp="label"
                variant="filled"
                style={{ width: '100%' }}
                options={visibleMenu.map((item) => ({ value: item.key, label: item.label }))}
                onSelect={(key) => navigate(key)}
              />
            </div>

            <Space size={12} wrap>
              <Text style={{ fontSize: 13, color: '#647082' }} className="portal-title">
                {user?.chucVu}
              </Text>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: '#dcecf7',
                    color: '#315d7e',
                    fontSize: 12,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {getInitials(displayName)}
                </span>
                <Text style={{ fontSize: 14, fontWeight: 500, color: '#193952' }}>{displayName}</Text>
              </div>
              <Button
                icon={<LogoutOutlined />}
                onClick={handleLogout}
                size="small"
                style={{
                  background: '#e9f3fa',
                  borderColor: 'transparent',
                  color: '#193952',
                  fontWeight: 500,
                }}
              >
                Đăng xuất
              </Button>
            </Space>
          </Header>

          <Content className="portal-content">
            <Outlet />
          </Content>
        </div>
      </Layout>
    </Layout>
  );
}
