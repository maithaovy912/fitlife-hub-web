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

const TIME_SLOT_OPTIONS = [
  { value: '05:00-09:00', label: '05:00 - 09:00 (Sáng sớm)' },
  { value: '09:00-12:00', label: '09:00 - 12:00 (Buổi sáng)' },
  { value: '12:00-17:00', label: '12:00 - 17:00 (Buổi chiều)' },
  { value: '17:00-19:00', label: '17:00 - 19:00 (Cao điểm chiều)' },
  { value: '17:00-21:00', label: '17:00 - 21:00 (Buổi tối)' },
  { value: '19:00-22:00', label: '19:00 - 22:00 (Tối muộn)' },
];

const MAX_OCCUPANCY_DAYS = 92;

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

  // Bộ lọc & dữ liệu Tab "Lấp đầy" (F32)
  const [occupancyRange, setOccupancyRange] = useState(getDefaultDateRange);
  const [occupancyMaCN, setOccupancyMaCN] = useState(lockedMaCN);
  const [khungGio, setKhungGio] = useState(undefined);
  const [occupancyRows, setOccupancyRows] = useState([]);
  const [occupancyLoading, setOccupancyLoading] = useState(false);
  const [occupancyError, setOccupancyError] = useState('');
  const [occupancyLatencyMs, setOccupancyLatencyMs] = useState(null);

  // Đồng bộ chi nhánh bị khóa khi đổi tài khoản
  useEffect(() => {
    if (!isChainManager) {
      setSelectedMaCN(lockedMaCN);
      setOccupancyMaCN(lockedMaCN);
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
      setOccupancyMaCN((prev) => prev || options[0]?.value || '');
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

  // Gọi F32 (Mật độ check-in & tỷ lệ lấp đầy theo khung giờ)
  const fetchOccupancy = useCallback(async () => {
    const targetMaCN = isChainManager ? occupancyMaCN : lockedMaCN;
    if (!targetMaCN || !occupancyRange?.[0] || !occupancyRange?.[1]) return;

    const totalDays = occupancyRange[1].startOf('day').diff(occupancyRange[0].startOf('day'), 'day') + 1;
    if (totalDays > MAX_OCCUPANCY_DAYS) {
      setOccupancyRows([]);
      setOccupancyLatencyMs(null);
      setOccupancyError(`Khoảng ngày báo cáo lấp đầy tối đa là ${MAX_OCCUPANCY_DAYS} ngày (đang chọn ${totalDays} ngày).`);
      return;
    }

    setOccupancyLoading(true);
    setOccupancyError('');
    try {
      const params = {
        MaCN: targetMaCN,
        tuNgay: occupancyRange[0].format('YYYY-MM-DD'),
        denNgay: occupancyRange[1].format('YYYY-MM-DD'),
      };
      if (khungGio) {
        params.khungGio = khungGio;
      }
      const res = await api.get('/reports/occupancy', { params });
      setOccupancyRows(Array.isArray(res.data) ? res.data : []);
      setOccupancyLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      setOccupancyRows([]);
      setOccupancyLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setOccupancyError(err?.message || 'Không thể tải báo cáo mật độ check-in & tỷ lệ lấp đầy.');
    } finally {
      setOccupancyLoading(false);
    }
  }, [isChainManager, lockedMaCN, occupancyMaCN, occupancyRange, khungGio]);

  useEffect(() => {
    if (isChainManager) {
      fetchSystemRevenue();
    }
  }, [isChainManager, fetchSystemRevenue]);

  useEffect(() => {
    fetchBranchRevenue();
  }, [fetchBranchRevenue]);

  useEffect(() => {
    if (activeTab === 'occupancy') {
      fetchOccupancy();
    }
  }, [activeTab, fetchOccupancy]);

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

  const occupancySummary = useMemo(() => {
    const capacity = occupancyRows[0]?.SucChuaToiDa || 0;
    const totalEntries = occupancyRows.reduce((acc, item) => acc + Number(item.SoLuotVao || 0), 0);
    const peakRow = occupancyRows.reduce(
      (best, item) => (Number(item.TyLeLapDayCaoNhat || 0) > Number(best?.TyLeLapDayCaoNhat || -1) ? item : best),
      null
    );
    return {
      capacity,
      totalEntries,
      peakRate: Number(peakRow?.TyLeLapDayCaoNhat || 0),
      peakSlot: peakRow?.KhungGio || '-',
    };
  }, [occupancyRows]);

  const renderOccupancyProgress = (val) => {
    const percent = Number(val || 0);
    const isOverload = percent >= 90;
    return (
      <Progress
        percent={Math.min(percent, 100)}
        size="small"
        strokeColor={isOverload ? '#ff4d4f' : undefined}
        status={isOverload ? 'exception' : 'normal'}
        format={() => (
          <Text strong={isOverload} type={isOverload ? 'danger' : undefined}>
            {percent.toFixed(2)}%
          </Text>
        )}
      />
    );
  };

  const occupancyColumns = [
    {
      title: 'Khung giờ',
      dataIndex: 'KhungGio',
      key: 'KhungGio',
      width: 130,
      render: (val) => <Text strong>{val}</Text>,
    },
    {
      title: 'Sức chứa',
      dataIndex: 'SucChuaToiDa',
      key: 'SucChuaToiDa',
      align: 'right',
      width: 100,
    },
    {
      title: 'Tổng lượt vào',
      dataIndex: 'SoLuotVao',
      key: 'SoLuotVao',
      align: 'right',
      width: 120,
    },
    {
      title: 'Lượt vào TB/ngày',
      dataIndex: 'LuotVaoTBMoiNgay',
      key: 'LuotVaoTBMoiNgay',
      align: 'right',
      width: 140,
      render: (val) => Number(val || 0).toFixed(2),
    },
    {
      title: 'Khách có mặt TB',
      dataIndex: 'KhachTrungBinh',
      key: 'KhachTrungBinh',
      align: 'right',
      width: 140,
      render: (val) => Number(val || 0).toFixed(2),
    },
    {
      title: 'Khách có mặt cao nhất',
      dataIndex: 'KhachCaoNhat',
      key: 'KhachCaoNhat',
      align: 'right',
      width: 155,
    },
    {
      title: 'Tỷ lệ lấp đầy TB',
      dataIndex: 'TyLeLapDayTB',
      key: 'TyLeLapDayTB',
      width: 185,
      render: renderOccupancyProgress,
    },
    {
      title: 'Tỷ lệ lấp đầy cao nhất',
      dataIndex: 'TyLeLapDayCaoNhat',
      key: 'TyLeLapDayCaoNhat',
      width: 195,
      render: renderOccupancyProgress,
    },
  ];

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
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="Phân biệt hai chỉ số trong báo cáo lấp đầy (F32)"
            description={
              <span>
                <strong>Lượt vào</strong> đếm số lượt check-in mới bắt đầu trong khung giờ đó (theo giờ <code>ThoiGianVao</code>).{' '}
                <strong>Đang có mặt</strong> (khách TB / cao nhất &amp; tỷ lệ lấp đầy) đếm số hội viên thực tế đang ở trong phòng tập trong khung giờ (gồm cả khách đã vào từ khung trước và chưa quét ra). Tỷ lệ lấp đầy từ <strong>90% trở lên</strong> được tô đỏ cảnh báo.
              </span>
            }
          />

          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <RangePicker
                value={occupancyRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) setOccupancyRange(dates);
                }}
                format="DD/MM/YYYY"
                allowClear={false}
              />
              <Select
                value={occupancyMaCN || undefined}
                onChange={setOccupancyMaCN}
                options={branchOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 240 }}
              />
              <Select
                value={khungGio}
                onChange={setKhungGio}
                options={TIME_SLOT_OPTIONS}
                allowClear
                placeholder="Tất cả khung giờ mở cửa"
                style={{ width: 230 }}
              />
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={fetchOccupancy}
                loading={occupancyLoading}
                disabled={!(isChainManager ? occupancyMaCN : lockedMaCN)}
              >
                Xem lấp đầy
              </Button>
            </Space>
            {occupancyLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                latencyMs: {occupancyLatencyMs} ms
              </Tag>
            )}
          </Space>

          {occupancyError && <Alert type="error" showIcon message={occupancyError} />}

          <Row gutter={16}>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic
                  title="Sức chứa tối đa chi nhánh"
                  value={occupancySummary.capacity}
                  suffix="khách"
                />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic
                  title="Tổng lượt check-in vào"
                  value={occupancySummary.totalEntries}
                  suffix="lượt"
                />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic
                  title={`Tỷ lệ lấp đầy cao nhất (${occupancySummary.peakSlot})`}
                  value={occupancySummary.peakRate}
                  precision={2}
                  suffix="%"
                  valueStyle={occupancySummary.peakRate >= 90 ? { color: '#cf1322' } : undefined}
                />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Mật độ check-in & tỷ lệ lấp đầy theo khung giờ">
            <Table
              rowKey="KhungGio"
              columns={occupancyColumns}
              dataSource={occupancyRows}
              loading={occupancyLoading}
              pagination={false}
              scroll={{ x: 1100 }}
              locale={{
                emptyText: <Empty description="Không có khung giờ mở cửa hoặc dữ liệu phù hợp" />,
              }}
            />
          </Card>
        </Space>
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
