import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Button, Form, Input } from 'antd';
import { ArrowRightOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import './LoginPage.css';

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) return <Navigate to="/dashboard" replace />;

  async function submit({ tenDangNhap, matKhau }) {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const response = await api.post('/auth/login', { tenDangNhap: tenDangNhap.trim(), matKhau });
      try {
        login(response?.data?.user, response?.data?.token);
      } catch {
        setError('Không thể tạo phiên đăng nhập. Vui lòng thử lại.');
      }
    } catch (err) {
      setError(err?.success === false ? err.message : 'Chưa kết nối được máy chủ. Vui lòng thử lại.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-brand">
          <div className="login-wordmark">
            <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
              <rect width="40" height="40" rx="11" fill="#65edd1" />
              <path d="M5 22h8l5-12 5 20 4-10h8" fill="none" stroke="#062248"
                strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            FitLife Hub
          </div>
          <div className="login-caption">
            <span>OPERATIONS PORTAL</span>
            <h2>Quản lý chuỗi<br />phòng tập</h2>
          </div>
          <svg className="login-track" viewBox="0 0 460 300" aria-hidden="true">
            <g fill="none" transform="rotate(-32 240 170)">
              {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
                <rect key={i} x={-245 - 15 * i} y={130 - 15 * i} width={570 + 30 * i}
                  height={120 + 30 * i} rx={60 + 15 * i}
                  stroke={i === 4 ? '#65edd1' : '#568bea'} strokeWidth={i === 4 ? 6 : 1.5} />
              ))}
              <path d="M106 50l14 20-14 20m28-40 14 20-14 20" stroke="white" strokeWidth="7" />
            </g>
          </svg>
        </div>
        <div className="login-form">
          <h1>Đăng nhập</h1>
          <p>Sử dụng tài khoản nội bộ FitLife Hub.</p>
          <Form layout="vertical" requiredMark={false} size="large" onFinish={submit}>
            <Form.Item name="tenDangNhap" label="Tên đăng nhập"
              rules={[{ required: true, whitespace: true, message: 'Nhập tên đăng nhập.' }]}>
              <Input autoComplete="username" prefix={<UserOutlined />} maxLength={50}
                placeholder="Nhập tên đăng nhập" />
            </Form.Item>
            <Form.Item name="matKhau" label="Mật khẩu"
              rules={[{ required: true, message: 'Nhập mật khẩu.' }]}>
              <Input.Password autoComplete="current-password" prefix={<LockOutlined />}
                placeholder="Nhập mật khẩu" />
            </Form.Item>
            {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 18 }} />}
            <Button type="primary" block htmlType="submit" loading={submitting}>
              Đăng nhập <ArrowRightOutlined />
            </Button>
          </Form>
        </div>
      </section>
    </main>
  );
}
