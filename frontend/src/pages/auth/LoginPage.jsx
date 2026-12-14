import { Card, Button, Select, Space, Typography } from 'antd';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ALL_ROLES, ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

const options = ALL_ROLES.map(role => ({
  value: role,
  label: role === ROLE.CHAIN_MANAGER ? 'Ban Giám đốc' : role,
}));

export default function LoginPage() {
  const [role, setRole] = useState(ROLE.BRANCH_MANAGER);
  const { login, isAuthenticated } = useAuth();

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  const handleDemoLogin = () => {
    const user = role === ROLE.CHAIN_MANAGER
      ? { maNV: null, hoTen: 'Ban Giám đốc', chucVu: role, maCN: null }
      : { maNV: 'NV001', hoTen: `Demo (${role})`, chucVu: role, maCN: 'CN01' };
    login(user, 'demo-jwt-token');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
      <Card style={{ width: 400 }}>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <Title level={3} style={{ textAlign: 'center', margin: 0 }}>FitLife Hub Login</Title>
          <Text type="secondary">Chọn vai trò để xem thử các màn hình được phép truy cập.</Text>
          <Select
            value={role}
            onChange={setRole}
            options={options}
            style={{ width: '100%' }}
          />
          <Button type="primary" block onClick={handleDemoLogin}>
            Vào hệ thống (Demo)
          </Button>
        </Space>
      </Card>
    </div>
  );
}
