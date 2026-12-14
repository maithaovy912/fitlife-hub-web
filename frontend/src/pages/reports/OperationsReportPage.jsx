import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Progress,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  BarChartOutlined,
  ClockCircleOutlined,
  DollarOutlined,
  FileTextOutlined,
  GlobalOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { RangePicker } = DatePicker;
const { Title, Text } = Typography;

const PERIOD_OPTIONS = [
  { value: 'ngay', label: 'Theo ngày' },
  { value: 'thang', label: 'Theo tháng' },
  { value: 'quy', label: 'Theo quý' },
  { value: 'nam', label: 'Theo năm' },
];

const currencyFormatter = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatCurrency(value) {
  const num = Number(value || 0);
  return `${currencyFormatter.format(num)} đ`;
}

function getDefaultDateRange() {
  return [dayjs().startOf('month'), dayjs()];
}

export default function OperationsReportPage() {
  const { user } = useAuth();
  const isChainManager = user?.chucVu === ROLE.CHAIN_MANAGER;
  const lockedMaCN = !isChainManager ? user?.maCN || '' : '';

  const [activeTab, setActiveTab] = useState('revenue');

  // Bộ lọc & dữ liệu Tab "Doanh thu" (F30)
  const [revenueRange, setRevenueRange] = useState(getDefaultDateRange);
  const [kyThongKe, setKyThongKe] = useState('ngay');
  const [selectedMaCN, setSelectedMaCN] = useState(lockedMaCN);
  const [branchOptions, setBranchOptions] = useState([]);
  const [revenueData, setRevenueData] = useState({ theoKy: [], theoHinhThuc: [] });
  const [revenueLoading, setRevenueLoading] = useState(false);
  const [revenueError, setRevenueError] = useState('');
  const [revenueLatencyMs, setRevenueLatencyMs] = useState(null);

  // Bộ lọc & dữ liệu Tab "Toàn hệ thống" (F31 - chỉ Quản lý cấp cao)
  const [systemRange, setSystemRange] = useState(getDefaultDateRange);
  const [systemRows, setSystemRows] = useState([]);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState('');
  const [systemLatencyMs, setSystemLatencyMs] = useState(null);

  // Đồng bộ chi nhánh bị khóa khi đổi tài khoản
  useEffect(() => {
    if (!isChainManager) {
      setSelectedMaCN(lockedMaCN);
      setBranchOptions(lockedMaCN ? [{ value: lockedMaCN, label: lockedMaCN }] : []);
    }
  }, [isChainManager, lockedMaCN]);

  // Gọi F31 (chỉ Quản lý cấp cao) - đồng thời nạp danh sách chi nhánh cho bộ lọc F30
  const fetchSystemRevenue = useCallback(async () => {
    if (!isChainManager || !systemRange?.[0] || !systemRange?.[1]) return;

    setSystemLoading(true);
    setSystemError('');
    try {
      const res = await api.get('/reports/revenue/system', {
        params: {
          tuNgay: systemRange[0].format('YYYY-MM-DD'),
          denNgay: systemRange[1].format('YYYY-MM-DD'),
        },
      });
      const rows = Array.isArray(res.data) ? res.data : [];
      setSystemRows(rows);
      setSystemLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);

      const options = rows.map((row) => ({
        value: row.MaCN,
        label: `${row.MaCN} - ${row.TenCN}`,
      }));
      setBranchOptions(options);
      setSelectedMaCN((prev) => prev || options[0]?.value || '');
    } catch (err) {
      setSystemRows([]);
      setSystemLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setSystemError(err?.message || 'Không thể tải báo cáo doanh thu toàn hệ thống.');
    } finally {
      setSystemLoading(false);
    }
  }, [isChainManager, systemRange]);

  // Gọi F30 (Doanh thu chi nhánh)
  const fetchBranchRevenue = useCallback(async () => {
    const targetMaCN = isChainManager ? selectedMaCN : lockedMaCN;
    if (!targetMaCN || !revenueRange?.[0] || !revenueRange?.[1]) return;

    setRevenueLoading(true);
    setRevenueError('');
    try {
      const res = await api.get('/reports/revenue', {
        params: {
          MaCN: targetMaCN,
          kyThongKe,
          tuNgay: revenueRange[0].format('YYYY-MM-DD'),
          denNgay: revenueRange[1].format('YYYY-MM-DD'),
        },
      });
      setRevenueData({
        theoKy: Array.isArray(res.data?.theoKy) ? res.data.theoKy : [],
        theoHinhThuc: Array.isArray(res.data?.theoHinhThuc) ? res.data.theoHinhThuc : [],
      });
      setRevenueLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      setRevenueData({ theoKy: [], theoHinhThuc: [] });
      setRevenueLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setRevenueError(err?.message || 'Không thể tải báo cáo doanh thu chi nhánh.');
    } finally {
      setRevenueLoading(false);
    }
  }, [isChainManager, lockedMaCN, selectedMaCN, kyThongKe, revenueRange]);

  useEffect(() => {
    if (isChainManager) {
      fetchSystemRevenue();
    }
  }, [isChainManager, fetchSystemRevenue]);

  useEffect(() => {
    fetchBranchRevenue();
  }, [fetchBranchRevenue]);

  const branchSummary = useMemo(() => {
    const totalRevenue = revenueData.theoKy.reduce((acc, item) => acc + Number(item.DoanhThu || 0), 0);
    const totalInvoices = revenueData.theoKy.reduce((acc, item) => acc + Number(item.SoHoaDon || 0), 0);
    return { totalRevenue: Number(totalRevenue.toFixed(2)), totalInvoices };
  }, [revenueData.theoKy]);

  const systemSummary = useMemo(() => {
    const totalRevenue = systemRows.reduce((acc, item) => acc + Number(item.DoanhThu || 0), 0);
    const totalInvoices = systemRows.reduce((acc, item) => acc + Number(item.SoHoaDon || 0), 0);
    return { totalRevenue: Number(totalRevenue.toFixed(2)), totalInvoices };
  }, [systemRows]);

  const periodColumns = [
    { title: 'Kỳ bắt đầu', dataIndex: 'KyBatDau', key: 'KyBatDau', width: 140 },
    { title: 'Mã CN', dataIndex: 'MaCN', key: 'MaCN', width: 110 },
    { title: 'Tên chi nhánh', dataIndex: 'TenCN', key: 'TenCN' },
    { title: 'Số hóa đơn', dataIndex: 'SoHoaDon', key: 'SoHoaDon', align: 'right', width: 130 },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      align: 'right',
      width: 180,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
  ];

  const paymentMethodColumns = [
    {
      title: 'Hình thức thanh toán',
      dataIndex: 'HinhThucThanhToan',
      key: 'HinhThucThanhToan',
      render: (val) => val || 'Chưa rõ',
    },
    { title: 'Số hóa đơn', dataIndex: 'SoHoaDon', key: 'SoHoaDon', align: 'right', width: 140 },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      align: 'right',
      width: 200,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
  ];

  const systemColumns = [
    {
      title: 'Hạng',
      dataIndex: 'Hang',
      key: 'Hang',
      align: 'center',
      width: 90,
      render: (rank) => {
        const color = rank === 1 ? 'gold' : rank === 2 ? 'blue' : rank === 3 ? 'volcano' : 'default';
        return <Tag color={color}>#{rank}</Tag>;
      },
    },
    { title: 'Mã CN', dataIndex: 'MaCN', key: 'MaCN', width: 110 },
    { title: 'Tên chi nhánh', dataIndex: 'TenCN', key: 'TenCN' },
    { title: 'Số hóa đơn', dataIndex: 'SoHoaDon', key: 'SoHoaDon', align: 'right', width: 130 },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      align: 'right',
      width: 180,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
    {
      title: 'Tỷ trọng',
      dataIndex: 'TyTrong',
      key: 'TyTrong',
      width: 220,
      render: (val) => {
        const percent = Number(val || 0);
        return (
          <Progress
            percent={percent}
            size="small"
            format={(p) => `${Number(p || 0).toFixed(2)}%`}
          />
        );
      },
    },
  ];

  const tabItems = [
    {
      key: 'revenue',
      label: (
        <span>
          <BarChartOutlined /> Doanh thu
        </span>
      ),
      children: (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <RangePicker
                value={revenueRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) setRevenueRange(dates);
                }}
                format="DD/MM/YYYY"
                allowClear={false}
              />
              <Select
                value={kyThongKe}
                onChange={setKyThongKe}
                options={PERIOD_OPTIONS}
                style={{ width: 140 }}
              />
              <Select
                value={selectedMaCN || undefined}
                onChange={setSelectedMaCN}
                options={branchOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 240 }}
              />
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={fetchBranchRevenue}
                loading={revenueLoading}
                disabled={!(isChainManager ? selectedMaCN : lockedMaCN)}
              >
                Xem báo cáo
              </Button>
            </Space>
            {revenueLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                latencyMs: {revenueLatencyMs} ms
              </Tag>
            )}
          </Space>

          {revenueError && <Alert type="error" showIcon message={revenueError} />}

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Card size="small">
                <Statistic
                  title="Tổng doanh thu (Đã thanh toán)"
                  value={branchSummary.totalRevenue}
                  precision={2}
                  prefix={<DollarOutlined />}
                  suffix="đ"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12}>
              <Card size="small">
                <Statistic
                  title="Tổng số hóa đơn"
                  value={branchSummary.totalInvoices}
                  prefix={<FileTextOutlined />}
                />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Doanh thu theo kỳ">
            <Table
              rowKey={(record) => `${record.MaCN}-${record.KyBatDau}`}
              columns={periodColumns}
              dataSource={revenueData.theoKy}
              loading={revenueLoading}
              pagination={{ pageSize: 10 }}
              locale={{
                emptyText: <Empty description="Không có dữ liệu doanh thu theo kỳ trong khoảng ngày đã chọn" />,
              }}
            />
          </Card>

          <Card size="small" title="Doanh thu theo hình thức thanh toán">
            <Table
              rowKey={(record) => record.HinhThucThanhToan || 'khac'}
              columns={paymentMethodColumns}
              dataSource={revenueData.theoHinhThuc}
              loading={revenueLoading}
              pagination={false}
              locale={{
                emptyText: <Empty description="Không có dữ liệu theo hình thức thanh toán" />,
              }}
            />
          </Card>
        </Space>
      ),
    },
    ...(isChainManager
      ? [
          {
            key: 'system',
            label: (
              <span>
                <GlobalOutlined /> Toàn hệ thống
              </span>
            ),
            children: (
              <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
                  <Space wrap>
                    <RangePicker
                      value={systemRange}
                      onChange={(dates) => {
                        if (dates && dates[0] && dates[1]) setSystemRange(dates);
                      }}
                      format="DD/MM/YYYY"
                      allowClear={false}
                    />
                    <Button
                      type="primary"
                      icon={<ReloadOutlined />}
                      onClick={fetchSystemRevenue}
                      loading={systemLoading}
                    >
                      Xem toàn chuỗi
                    </Button>
                  </Space>
                  {systemLatencyMs !== null && (
                    <Tag icon={<ClockCircleOutlined />} color="cyan">
                      latencyMs: {systemLatencyMs} ms
                    </Tag>
                  )}
                </Space>

                {systemError && <Alert type="error" showIcon message={systemError} />}

                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Card size="small">
                      <Statistic
                        title="Tổng doanh thu toàn chuỗi"
                        value={systemSummary.totalRevenue}
                        precision={2}
                        prefix={<DollarOutlined />}
                        suffix="đ"
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Card size="small">
                      <Statistic
                        title="Tổng số hóa đơn toàn chuỗi"
                        value={systemSummary.totalInvoices}
                        prefix={<FileTextOutlined />}
                      />
                    </Card>
                  </Col>
                </Row>

                <Card size="small" title="Xếp hạng doanh thu theo chi nhánh">
                  <Table
                    rowKey="MaCN"
                    columns={systemColumns}
                    dataSource={systemRows}
                    loading={systemLoading}
                    pagination={false}
                    locale={{
                      emptyText: <Empty description="Chưa có dữ liệu chi nhánh" />,
                    }}
                  />
                </Card>
              </Space>
            ),
          },
        ]
      : []),
    {
      key: 'occupancy',
      label: (
        <span>
          <TeamOutlined /> Lấp đầy
        </span>
      ),
      children: (
        <Card>
          <Empty description="Báo cáo mật độ check-in & tỷ lệ lấp đầy theo khung giờ (F32) sẽ được triển khai ở task RPT-02." />
        </Card>
      ),
    },
  ];

  return (
    <Card>
      <Space direction="vertical" size="small" style={{ width: '100%', marginBottom: 16 }}>
        <Space align="center">
          <Tag color="geekblue">SCR-71</Tag>
          <Title level={4} style={{ margin: 0 }}>
            Báo cáo Doanh thu &amp; Tỷ lệ Lấp đầy
          </Title>
        </Space>
        <Text type="secondary">
          Chức năng: {isChainManager ? 'F30, F31, F32' : 'F30, F32'} · Chỉ tính hóa đơn trạng thái Đã thanh toán theo NgayThanhToan.
        </Text>
      </Space>

      <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
    </Card>
  );
}
