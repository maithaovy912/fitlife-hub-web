import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Card, Progress, Select, Space, Spin, Typography } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

function errorMessage(error, fallback) {
  return error?.message || error?.data?.message || fallback;
}

export default function LiveOccupancyPage() {
  const { user } = useAuth();
  const isChainManager = user?.chucVu === ROLE.CHAIN_MANAGER;
  const tokenMaCN = user?.maCN || '';
  const [branches, setBranches] = useState([]);
  const [maCN, setMaCN] = useState(isChainManager ? undefined : tokenMaCN);
  const [occupancy, setOccupancy] = useState(null);
  const [loadingBranches, setLoadingBranches] = useState(isChainManager);
  const [loadingOccupancy, setLoadingOccupancy] = useState(false);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    if (!isChainManager) return undefined;
    setLoadingBranches(true);
    api.get('/reports/branches')
      .then((response) => {
        if (!active) return;
        const items = Array.isArray(response.data) ? response.data : [];
        setBranches(items);
        setMaCN((current) => current || items[0]?.MaCN);
      })
      .catch((error) => {
        if (active) setLoadError(errorMessage(error, 'Không thể tải danh sách chi nhánh.'));
      })
      .finally(() => {
        if (active) setLoadingBranches(false);
      });
    return () => { active = false; };
  }, [isChainManager]);

  const fetchOccupancy = async (branchCode = maCN) => {
    if (!branchCode) {
      setLoadError('Vui lòng chọn chi nhánh.');
      return;
    }
    setLoadingOccupancy(true);
    setLoadError('');
    try {
      const response = await api.get(`/branches/${encodeURIComponent(branchCode)}/occupancy`);
      setOccupancy(response.data);
    } catch (error) {
      setLoadError(errorMessage(error, 'Không thể tải dữ liệu mật độ hiện tại.'));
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

  const ratio = useMemo(() => {
    if (!occupancy) return 0;
    const capacity = Number(occupancy.sucChuaToiDa);
    if (!capacity) return 0;
    return Number(((Number(occupancy.dangCoMat) * 100) / capacity).toFixed(2));
  }, [occupancy]);

  const overCapacity = Number(occupancy?.dangCoMat || 0) > Number(occupancy?.sucChuaToiDa || 0);
  const nearlyFull = ratio >= 90;
  const warning = overCapacity
    ? 'Vượt sức chứa'
    : nearlyFull ? 'Sắp đầy - đang đạt 90% trở lên' : '';

  const branchOptions = branches.map((branch) => ({
    value: branch.MaCN,
    label: branch.TenCN && branch.TenCN !== branch.MaCN
      ? `${branch.MaCN} - ${branch.TenCN}`
      : branch.MaCN,
  }));

  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <Title level={3} style={{ margin: 0 }}>Giám sát khách đang có mặt</Title>
        <Button icon={<ReloadOutlined />} onClick={() => fetchOccupancy(maCN)} loading={loadingOccupancy}>
          Làm mới
        </Button>
      </div>

      {isChainManager ? (
        <Spin spinning={loadingBranches}>
          <Select
            style={{ width: '100%', maxWidth: 480 }}
            size="large"
            value={maCN}
            options={branchOptions}
            onChange={setMaCN}
            placeholder="Chọn chi nhánh"
          />
        </Spin>
      ) : (
        <Text type="secondary">Chi nhánh: <Text strong>{maCN || 'Chưa xác định'}</Text></Text>
      )}

      {loadError && <Alert type="error" showIcon message={loadError} />}

      <Spin spinning={loadingOccupancy}>
        {occupancy && (
          <Card>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 24, alignItems: 'center' }}>
              <div>
                <Text type="secondary">Đang có mặt</Text>
                <div style={{ fontSize: 72, lineHeight: 1, fontWeight: 800, color: overCapacity ? '#cf1322' : '#1677ff' }}>
                  {occupancy.dangCoMat}
                </div>
              </div>
              <div>
                <Text type="secondary">Sức chứa tối đa</Text>
                <div style={{ fontSize: 72, lineHeight: 1, fontWeight: 800 }}>
                  {occupancy.sucChuaToiDa}
                </div>
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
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
