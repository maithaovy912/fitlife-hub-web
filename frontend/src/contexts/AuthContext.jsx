import { createContext, useContext, useEffect, useState } from 'react';
import { Button, Result, Spin } from 'antd';
import api from '../services/api';
import { hasAnyRole, ROLE } from '../constants/roles';

const AuthContext = createContext(null);

function normalizeSession(user, token) {
  if (!hasAnyRole(user) || typeof token !== 'string' || !token.trim()) {
    throw new Error('Phiên đăng nhập thiếu vai trò hợp lệ hoặc token.');
  }
  const chucVu = user.chucVu ?? user.ChucVu ?? user.role;
  const isDirector = chucVu === ROLE.CHAIN_MANAGER;
  return {
    ...user,
    chucVu,
    maNV: isDirector ? null : (user.maNV ?? user.MaNV),
    maCN: isDirector ? null : (user.maCN ?? user.MaCN ?? user.maCNMoi ?? user.MaCNMoi),
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => Boolean(localStorage.getItem('token')));
  const [unavailable, setUnavailable] = useState(false);

  // Không cấp quyền dựa vào user trong localStorage. Kiểm tra lại phiên khi tải trang.
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      localStorage.removeItem('user');
      setChecking(false);
      return;
    }
    let active = true;
    api
      .get('/auth/me')
      .then(({ data }) => {
        if (!active) return;
        const session = normalizeSession(data.user, token);
        localStorage.setItem('user', JSON.stringify(session));
        setUser(session);
      })
      .catch(() => {
        // Axios đã xóa token khi nhận 401. Giữ phiên nếu chỉ mất kết nối.
        if (active) setUnavailable(Boolean(localStorage.getItem('token')));
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = (userData, token) => {
    const session = normalizeSession(userData, token);
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(session));
    setUser(session);
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
    setUnavailable(false);
  };

  if (checking) return <Spin fullscreen tip="Đang kiểm tra phiên đăng nhập…" />;
  if (unavailable) {
    return (
      <Result
        status="warning"
        title="Chưa thể kiểm tra phiên đăng nhập"
        extra={[
          <Button type="primary" key="retry" onClick={() => window.location.reload()}>
            Thử lại
          </Button>,
          <Button key="logout" onClick={logout}>
            Đăng xuất
          </Button>,
        ]}
      />
    );
  }

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: Boolean(user), login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider.');
  }
  return context;
}
