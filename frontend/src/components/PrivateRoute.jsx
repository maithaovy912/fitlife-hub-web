import { Navigate } from 'react-router-dom';
import { Result, Button } from 'antd';
import { useAuth } from '../contexts/AuthContext';
import { hasAnyRole } from '../constants/roles';

export default function PrivateRoute({ children, roles = [] }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!hasAnyRole(user, roles)) {
    return (
      <Result
        status="403"
        title="403 - Không có quyền truy cập"
        subTitle={`Tài khoản hiện tại không được phép truy cập màn hình này.`}
        extra={
          <Button type="primary" href="/dashboard">
            Về trang chủ
          </Button>
        }
      />
    );
  }

  return children;
}
