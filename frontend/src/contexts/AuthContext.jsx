import { createContext, useContext, useMemo, useState } from 'react';

const AuthContext = createContext(null);

function readStoredSession() {
  try {
    const token = localStorage.getItem('token');
    const rawUser = localStorage.getItem('user');

    if (!token || !rawUser) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      return null;
    }

    const user = JSON.parse(rawUser);
    if (!user || typeof user !== 'object' || Array.isArray(user)) {
      throw new Error('Invalid user session');
    }

    return user;
  } catch {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredSession);

  const login = (userData, token) => {
    if (!userData || typeof userData !== 'object' || !token) {
      throw new Error('Thiếu thông tin người dùng hoặc token đăng nhập.');
    }

    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(userData));
    setUser(userData);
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
