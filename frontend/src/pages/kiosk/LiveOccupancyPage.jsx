import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Progress, Space, Spin, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

export default function LiveOccupancyPage() {
  const { user } = useAuth();
  const isChainManager = user?.chucVu === ROLE.CHAIN_MANAGER;
  const maCN = isChainManager ? '' : user?.maCN || '';
  const [occupancy, setOccupancy] = useState(null);
  const [loadingOccupancy, setLoadingOccupancy] = useState(false);
  const [loadError, setLoadError] = useState('');

  const fetchOccupancy = async (branchCode = maCN) => {
    if (!branchCode) return;
    setLoadingOccupancy(true);
    setLoadError('');
    try {
      const response = await api.get(`/branches/${encodeURIComponent(branchCode)}/occupancy`);
      setOccupancy(response.data);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Không thể tải dữ liệu mật độ hiện tại.'));
      setOccupancy(null);
    } finally {
      setLoadingOccupancy(false);
    }
  };

  useEffect(() => {
    if (!maCN) return undefined;
    fetchOccupancy(maCN);
    const timer = window.setInterval(() => fetchOccupancy(maCN), 15000);
    return () => window.clearInterval(timer);
  }, [maCN]);

  const present = Number(occupancy?.soKhachHienTai ?? occupancy?.dangCoMat ?? 0);
  const capacity = Number(occupancy?.sucChuaToiDa ?? 0);
  const ratio = useMemo(() => {
    if (!capacity) return 0;
    return Number(((present * 100) / capacity).toFixed(2));
  }, [present, capacity]);

  const warningText = String(occupancy?.canhBao || occupancy?.warning || '').trim();
  const overCapacity = Boolean(occupancy?.quaTai) || (capacity > 0 && present >= capacity);
  const nearlyFull = warningText ? !/vượt/i.test(warningText) : ratio >= 90;
  const warning = overCapacity
    ? warningText || 'Vượt sức chứa'
    : warningText || (ratio >= 90 ? 'Sắp đầy - đang đạt 90% trở lên' : '');

  if (isChainManager) {
    return (
      <Alert
        type="info"
        showIcon
        message="Vai trò Quản lý cấp cao không được phép giám sát mật độ chi nhánh."
      />
    );
  }

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 16,
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <Title className="page-title" level={1} style={{ margin: '0 0 4px' }}>
            Khách đang có mặt
          </Title>
          <Text type="secondary">
            Chi nhánh <Text strong>{maCN || 'Chưa xác định'}</Text> · Tự cập nhật mỗi 15 giây
          </Text>
        </div>
        <Button icon={<ReloadOutlined />} onClick={() => fetchOccupancy(maCN)} loading={loadingOccupancy}>
          Làm mới
        </Button>
      </div>

      {loadError && <Alert type="error" showIcon message={loadError} />}

      <Spin spinning={loadingOccupancy}>
        {occupancy && (
          <Card>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: 24,
                alignItems: 'center',
              }}
            >
              <div>
                <Text type="secondary">Đang có mặt</Text>
                <div
                  style={{
                    fontSize: 54,
                    lineHeight: 1.25,
                    fontWeight: 800,
                    color: overCapacity ? '#cf1322' : '#1677ff',
                  }}
                >
                  {present}
                </div>
              </div>
              <div>
                <Text type="secondary">Sức chứa tối đa</Text>
                <div style={{ fontSize: 54, lineHeight: 1.25, fontWeight: 800 }}>{capacity}</div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <Text type="secondary">Tỷ lệ lấp đầy</Text>
                <Progress
                  percent={ratio}
                  status={overCapacity ? 'exception' : nearlyFull ? 'active' : 'normal'}
                  strokeColor={overCapacity ? '#cf1322' : nearlyFull ? '#faad14' : '#1677ff'}
                />
                {warning && (
                  <Alert
                    style={{ marginTop: 16 }}
                    type={overCapacity ? 'error' : 'warning'}
                    showIcon
                    message={warning}
                  />
                )}
              </div>
            </div>
          </Card>
        )}
      </Spin>
    </Space>
  );
}
