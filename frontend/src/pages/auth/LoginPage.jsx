import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Alert, Button, Form, Input } from 'antd';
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
    <main className="login-page morning-sky">
      <div className="morning-hills" aria-hidden="true" />
      <section className="login-panel">
        <div className="login-wordmark">
          <span className="portal-brand-mark" aria-hidden="true" />
          FitLife Hub
        </div>
        <div className="login-form">
          <h1>Đăng nhập</h1>
          <p>Sử dụng tài khoản nội bộ FitLife Hub.</p>
          <Form layout="vertical" requiredMark={false} size="large" onFinish={submit}>
            <Form.Item
              name="tenDangNhap"
              label="Tên đăng nhập"
              rules={[{ required: true, whitespace: true, message: 'Nhập tên đăng nhập.' }]}
            >
              <Input autoComplete="username" maxLength={50} placeholder="Nhập tên đăng nhập" />
            </Form.Item>
            <Form.Item
              name="matKhau"
              label="Mật khẩu"
              rules={[{ required: true, message: 'Nhập mật khẩu.' }]}
            >
              <Input.Password autoComplete="current-password" placeholder="Nhập mật khẩu" />
            </Form.Item>
            {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 18 }} />}
            <Button type="primary" block htmlType="submit" loading={submitting}>
              Đăng nhập
            </Button>
          </Form>
        </div>
      </section>
    </main>
  );
}
