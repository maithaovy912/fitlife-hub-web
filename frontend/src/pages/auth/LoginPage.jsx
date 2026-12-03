import { Card, Button, Select, Space, Typography } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';

const { Title, Text } = Typography;

const DEMO_ROLES = [
  'Quản lý cấp cao',
  'Quản lý chi nhánh',
  'Lễ tân',
  'Nhân viên bán hàng',
  'HLV',
];

export default function LoginPage() {
  const [role, setRole] = useState('Quản lý chi nhánh');
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleDemoLogin = () => {
    login(
      { maNV: 'NV001', hoTen: `Demo (${role})`, chucVu: role, maCN: role === 'Quản lý cấp cao' ? null : 'CN01' },
      'demo-jwt-token'
    );
    navigate('/dashboard');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#f0f2f5' }}>
      <Card style={{ width: 400 }}>
        <Space direction="vertical" style={{ width: '100%' }} size="middle">
          <Title level={3} style={{ textAlign: 'center', margin: 0 }}>FitLife Hub Login</Title>
          <Text type="secondary">Form thật sẽ nối API ở task FE-HR-01. Chọn nhanh vai trò để test khung Sidebar:</Text>
          <Select
            value={role}
            onChange={setRole}
            options={DEMO_ROLES.map((r) => ({ label: r, value: r }))}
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