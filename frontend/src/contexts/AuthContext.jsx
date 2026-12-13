import { createContext, useContext, useMemo, useState } from 'react';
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
    maNV: isDirector ? null : user.maNV ?? user.MaNV,
    maCN: isDirector ? null : user.maCN ?? user.MaCN ?? user.maCNMoi ?? user.MaCNMoi,
  };
}

function readStoredSession() {
  try {
    const token = localStorage.getItem('token');
    const rawUser = localStorage.getItem('user');

    return normalizeSession(JSON.parse(rawUser), token);
  } catch {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredSession);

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
  };

  const value = useMemo(() => ({
    user,
    isAuthenticated: Boolean(user && localStorage.getItem('token')),
    login,
    logout,
  }), [user]);

  return (
    <AuthContext.Provider value={value}>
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
