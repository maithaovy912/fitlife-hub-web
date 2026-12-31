import { formatVnd, formatDate, formatDongAmount } from '../../utils/displayFormat';
import './Reports.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Badge,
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
  ArrowDownOutlined,
  ArrowUpOutlined,
  BarChartOutlined,
  ClockCircleOutlined,
  DollarOutlined,
  FileTextOutlined,
  FireOutlined,
  GlobalOutlined,
  ReloadOutlined,
  RiseOutlined,
  TeamOutlined,
  TrophyOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { getDefaultDateRange } from './dateRange';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';
import { PaymentMixDonutChart, RevenueTrendChart, SystemBranchBarChart } from './RevenueCharts';
import { OccupancyHourlyChart, OccupancyPeakBreakdownChart } from './OccupancyCharts';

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

export default function OperationsReportPage() {
  const { user } = useAuth();
  const isChainManager = user?.chucVu === ROLE.CHAIN_MANAGER;
  const lockedMaCN = !isChainManager ? user?.maCN || '' : '';

  const [activeTab, setActiveTab] = useState('revenue');

  const [revenueRange, setRevenueRange] = useState(getDefaultDateRange);
  const [kyThongKe, setKyThongKe] = useState('ngay');
  const [selectedMaCN, setSelectedMaCN] = useState(lockedMaCN);
  const [branchOptions, setBranchOptions] = useState([]);
  const [revenueData, setRevenueData] = useState({ theoKy: [], theoHinhThuc: [] });
  const [revenueLoading, setRevenueLoading] = useState(false);
  const [revenueError, setRevenueError] = useState('');
  const [revenueLatencyMs, setRevenueLatencyMs] = useState(null);

  const [systemRange, setSystemRange] = useState(getDefaultDateRange);
  const [systemRows, setSystemRows] = useState([]);
  const [systemLoading, setSystemLoading] = useState(false);
  const [systemError, setSystemError] = useState('');
  const [systemLatencyMs, setSystemLatencyMs] = useState(null);

  const [occupancyRange, setOccupancyRange] = useState(getDefaultDateRange);
  const [occupancyMaCN, setOccupancyMaCN] = useState(lockedMaCN);
  const [khungGio, setKhungGio] = useState(undefined);
  const [occupancyRows, setOccupancyRows] = useState([]);
  const [occupancyLoading, setOccupancyLoading] = useState(false);
  const [occupancyError, setOccupancyError] = useState('');
  const [occupancyLatencyMs, setOccupancyLatencyMs] = useState(null);
  const [liveOccupancy, setLiveOccupancy] = useState(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState(false);

  // Bỏ qua kết quả cũ nếu bộ lọc đã thay đổi.
  const revenueAbortRef = useRef(null);
  const revenueReqIdRef = useRef(0);
  const systemAbortRef = useRef(null);
  const systemReqIdRef = useRef(0);
  const occupancyAbortRef = useRef(null);
  const occupancyReqIdRef = useRef(0);
  const liveAbortRef = useRef(null);
  const liveReqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      revenueAbortRef.current?.abort();
      systemAbortRef.current?.abort();
      occupancyAbortRef.current?.abort();
      liveAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isChainManager) {
      setSelectedMaCN(lockedMaCN);
      setOccupancyMaCN(lockedMaCN);
      setBranchOptions(lockedMaCN ? [{ value: lockedMaCN, label: lockedMaCN }] : []);
    }
  }, [isChainManager, lockedMaCN]);

  const fetchSystemRevenue = useCallback(async () => {
    if (!isChainManager || !systemRange?.[0] || !systemRange?.[1]) return;

    systemAbortRef.current?.abort();
    const controller = new AbortController();
    systemAbortRef.current = controller;
    const reqId = ++systemReqIdRef.current;

    setSystemLoading(true);
    setSystemError('');
    try {
      const res = await api.get('/reports/revenue/system', {
        params: {
          tuNgay: systemRange[0].format('YYYY-MM-DD'),
          denNgay: systemRange[1].format('YYYY-MM-DD'),
        },
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== systemReqIdRef.current) return;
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
      if (controller.signal.aborted || reqId !== systemReqIdRef.current) return;
      setSystemRows([]);
      setSystemLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setSystemError(err?.message || 'Không thể tải báo cáo doanh thu toàn hệ thống.');
    } finally {
      if (!controller.signal.aborted && reqId === systemReqIdRef.current) {
        setSystemLoading(false);
      }
    }
  }, [isChainManager, systemRange]);

  const fetchBranchRevenue = useCallback(async () => {
    const targetMaCN = isChainManager ? selectedMaCN : lockedMaCN;
    if (!targetMaCN || !revenueRange?.[0] || !revenueRange?.[1]) return;

    revenueAbortRef.current?.abort();
    const controller = new AbortController();
    revenueAbortRef.current = controller;
    const reqId = ++revenueReqIdRef.current;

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
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== revenueReqIdRef.current) return;
      setRevenueData({
        theoKy: Array.isArray(res.data?.theoKy) ? res.data.theoKy : [],
        theoHinhThuc: Array.isArray(res.data?.theoHinhThuc) ? res.data.theoHinhThuc : [],
      });
      setRevenueLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== revenueReqIdRef.current) return;
      setRevenueData({ theoKy: [], theoHinhThuc: [] });
      setRevenueLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setRevenueError(err?.message || 'Không thể tải báo cáo doanh thu chi nhánh.');
    } finally {
      if (!controller.signal.aborted && reqId === revenueReqIdRef.current) {
        setRevenueLoading(false);
      }
    }
  }, [isChainManager, lockedMaCN, selectedMaCN, kyThongKe, revenueRange]);

  const fetchLiveOccupancy = useCallback(async () => {
    const targetMaCN = isChainManager ? occupancyMaCN : lockedMaCN;
    if (!targetMaCN) return;

    liveAbortRef.current?.abort();
    const controller = new AbortController();
    liveAbortRef.current = controller;
    const reqId = ++liveReqIdRef.current;

    setLiveLoading(true);
    setLiveError(false);
    try {
      const res = await api.get('/reports/occupancy/live', {
        params: { MaCN: targetMaCN },
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== liveReqIdRef.current) return;
      if (res.data && typeof res.data.KhachHienTai === 'number') {
        setLiveOccupancy(res.data);
        setLiveError(false);
      } else {
        setLiveOccupancy(null);
        setLiveError(true);
      }
    } catch {
      if (controller.signal.aborted || reqId !== liveReqIdRef.current) return;
      setLiveOccupancy(null);
      setLiveError(true);
    } finally {
      if (!controller.signal.aborted && reqId === liveReqIdRef.current) {
        setLiveLoading(false);
      }
    }
  }, [isChainManager, lockedMaCN, occupancyMaCN]);

  const fetchOccupancy = useCallback(async () => {
    const targetMaCN = isChainManager ? occupancyMaCN : lockedMaCN;
    if (!targetMaCN || !occupancyRange?.[0] || !occupancyRange?.[1]) return;

    const totalDays = occupancyRange[1].startOf('day').diff(occupancyRange[0].startOf('day'), 'day') + 1;
    if (totalDays > MAX_OCCUPANCY_DAYS) {
      occupancyAbortRef.current?.abort();
      occupancyReqIdRef.current += 1;
      setOccupancyLoading(false);
      setOccupancyRows([]);
      setOccupancyLatencyMs(null);
      setOccupancyError(
        `Khoảng ngày báo cáo lấp đầy tối đa là ${MAX_OCCUPANCY_DAYS} ngày (đang chọn ${totalDays} ngày).`,
      );
      return;
    }

    occupancyAbortRef.current?.abort();
    const controller = new AbortController();
    occupancyAbortRef.current = controller;
    const reqId = ++occupancyReqIdRef.current;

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
      const res = await api.get('/reports/occupancy', { params, signal: controller.signal });
      if (controller.signal.aborted || reqId !== occupancyReqIdRef.current) return;
      setOccupancyRows(Array.isArray(res.data) ? res.data : []);
      setOccupancyLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== occupancyReqIdRef.current) return;
      setOccupancyRows([]);
      setOccupancyLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setOccupancyError(err?.message || 'Không thể tải báo cáo mật độ check-in & tỷ lệ lấp đầy.');
    } finally {
      if (!controller.signal.aborted && reqId === occupancyReqIdRef.current) {
        setOccupancyLoading(false);
      }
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
      fetchLiveOccupancy();
    }
  }, [activeTab, fetchOccupancy, fetchLiveOccupancy]);

  const periodRowsWithGrowth = useMemo(() => {
    return revenueData.theoKy.map((row, idx) => {
      const current = Number(row.DoanhThu || 0);
      const prev = idx > 0 ? Number(revenueData.theoKy[idx - 1].DoanhThu || 0) : null;
      const growthPct = prev !== null && prev > 0 ? ((current - prev) / prev) * 100 : null;
      return { ...row, growthPct };
    });
  }, [revenueData.theoKy]);

  const branchSummary = useMemo(() => {
    const rows = revenueData.theoKy;
    const totalRevenue = rows.reduce((acc, item) => acc + Number(item.DoanhThu || 0), 0);
    const totalInvoices = rows.reduce((acc, item) => acc + Number(item.SoHoaDon || 0), 0);
    const avgInvoiceValue = totalInvoices > 0 ? totalRevenue / totalInvoices : 0;

    let latestGrowthPct = null;
    let latestPeriodLabel = '';
    if (rows.length >= 2) {
      const prevRev = Number(rows[rows.length - 2].DoanhThu || 0);
      const lastRev = Number(rows[rows.length - 1].DoanhThu || 0);
      latestPeriodLabel = `${formatDate(rows[rows.length - 1].KyBatDau)} so với ${formatDate(rows[rows.length - 2].KyBatDau)}`;
      if (prevRev > 0) {
        latestGrowthPct = ((lastRev - prevRev) / prevRev) * 100;
      }
    }

    const peakRow = rows.reduce(
      (best, item) => (Number(item.DoanhThu || 0) > Number(best?.DoanhThu || -1) ? item : best),
      null,
    );

    return {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalInvoices,
      avgInvoiceValue: Number(avgInvoiceValue.toFixed(2)),
      latestGrowthPct,
      latestPeriodLabel,
      peakPeriod: formatDate(peakRow?.KyBatDau),
      peakRevenue: Number(peakRow?.DoanhThu || 0),
    };
  }, [revenueData.theoKy]);

  const systemSummary = useMemo(() => {
    const totalRevenue = systemRows.reduce((acc, item) => acc + Number(item.DoanhThu || 0), 0);
    const totalInvoices = systemRows.reduce((acc, item) => acc + Number(item.SoHoaDon || 0), 0);
    const leader = systemRows[0] || null;
    return {
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalInvoices,
      leaderName: leader ? `${leader.MaCN} - ${leader.TenCN}` : '-',
      leaderShare: Number(leader?.TyTrong || 0),
    };
  }, [systemRows]);

  const occupancySummary = useMemo(() => {
    const capacity = liveOccupancy?.SucChuaToiDa ?? occupancyRows[0]?.SucChuaToiDa ?? 0;
    const totalEntries = occupancyRows.reduce((acc, item) => acc + Number(item.SoLuotVao || 0), 0);
    const peakRow = occupancyRows.reduce(
      (best, item) =>
        Number(item.TyLeLapDayCaoNhat || 0) > Number(best?.TyLeLapDayCaoNhat || -1) ? item : best,
      null,
    );
    return {
      capacity,
      totalEntries,
      peakRate: Number(peakRow?.TyLeLapDayCaoNhat || 0),
      peakSlot: peakRow?.KhungGio || '-',
    };
  }, [occupancyRows, liveOccupancy]);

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
      className: 'report-value',
      width: 130,
      render: (val) => <Text strong>{val}</Text>,
    },
    {
      title: 'Sức chứa',
      dataIndex: 'SucChuaToiDa',
      key: 'SucChuaToiDa',
      className: 'report-value',
      align: 'right',
      width: 100,
    },
    {
      title: 'Tổng lượt vào',
      dataIndex: 'SoLuotVao',
      key: 'SoLuotVao',
      className: 'report-value',
      align: 'right',
      width: 120,
    },
    {
      title: 'Lượt vào TB/ngày',
      dataIndex: 'LuotVaoTBMoiNgay',
      key: 'LuotVaoTBMoiNgay',
      className: 'report-value',
      align: 'right',
      width: 140,
      render: (val) => Number(val || 0).toFixed(2),
    },
    {
      title: 'Khách có mặt TB',
      dataIndex: 'KhachTrungBinh',
      key: 'KhachTrungBinh',
      className: 'report-value',
      align: 'right',
      width: 140,
      render: (val) => Number(val || 0).toFixed(2),
    },
    {
      title: 'Khách có mặt cao nhất',
      dataIndex: 'KhachCaoNhat',
      key: 'KhachCaoNhat',
      className: 'report-value',
      align: 'right',
      width: 155,
    },
    {
      title: 'Tỷ lệ lấp đầy TB',
      dataIndex: 'TyLeLapDayTB',
      key: 'TyLeLapDayTB',
      className: 'report-value',
      width: 185,
      render: renderOccupancyProgress,
    },
    {
      title: 'Tỷ lệ lấp đầy cao nhất',
      dataIndex: 'TyLeLapDayCaoNhat',
      key: 'TyLeLapDayCaoNhat',
      className: 'report-value',
      width: 195,
      render: renderOccupancyProgress,
    },
  ];

  const periodColumns = [
    {
      title: 'Kỳ bắt đầu',
      dataIndex: 'KyBatDau',
      render: formatDate,
      key: 'KyBatDau',
      className: 'report-value',
      width: 130,
    },
    { title: 'Mã CN', dataIndex: 'MaCN', key: 'MaCN', className: 'report-value', width: 95 },
    { title: 'Tên chi nhánh', dataIndex: 'TenCN', key: 'TenCN' },
    {
      title: 'Số hóa đơn',
      dataIndex: 'SoHoaDon',
      key: 'SoHoaDon',
      className: 'report-value',
      align: 'right',
      width: 115,
    },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      className: 'report-value',
      align: 'right',
      width: 175,
      render: (val) => <Text strong>{formatVnd(val)}</Text>,
    },
    {
      title: 'So với kỳ trước',
      dataIndex: 'growthPct',
      key: 'growthPct',
      className: 'report-value',
      align: 'center',
      width: 145,
      render: (pct) => {
        if (pct === null || pct === undefined) return <Text type="secondary">—</Text>;
        const isUp = pct >= 0;
        return (
          <Tag color={isUp ? 'success' : 'error'} icon={isUp ? <ArrowUpOutlined /> : <ArrowDownOutlined />}>
            {isUp ? '+' : ''}
            {pct.toFixed(1)}%
          </Tag>
        );
      },
    },
  ];

  const paymentMethodColumns = [
    {
      title: 'Hình thức thanh toán',
      dataIndex: 'HinhThucThanhToan',
      key: 'HinhThucThanhToan',
      render: (val) => val || 'Chưa rõ',
    },
    {
      title: 'Số hóa đơn',
      dataIndex: 'SoHoaDon',
      key: 'SoHoaDon',
      className: 'report-value',
      align: 'right',
      width: 140,
    },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      className: 'report-value',
      align: 'right',
      width: 200,
      render: (val) => <Text strong>{formatVnd(val)}</Text>,
    },
  ];

  const systemColumns = [
    {
      title: 'Hạng',
      dataIndex: 'Hang',
      key: 'Hang',
      className: 'report-value',
      align: 'center',
      width: 90,
      render: (rank) => {
        const color = rank === 1 ? 'gold' : rank === 2 ? 'blue' : rank === 3 ? 'volcano' : 'default';
        return <Tag color={color}>#{rank}</Tag>;
      },
    },
    { title: 'Mã CN', dataIndex: 'MaCN', key: 'MaCN', className: 'report-value', width: 110 },
    { title: 'Tên chi nhánh', dataIndex: 'TenCN', key: 'TenCN' },
    {
      title: 'Số hóa đơn',
      dataIndex: 'SoHoaDon',
      key: 'SoHoaDon',
      className: 'report-value',
      align: 'right',
      width: 130,
    },
    {
      title: 'Doanh thu',
      dataIndex: 'DoanhThu',
      key: 'DoanhThu',
      className: 'report-value',
      align: 'right',
      width: 180,
      render: (val) => <Text strong>{formatVnd(val)}</Text>,
    },
    {
      title: 'Tỷ trọng',
      dataIndex: 'TyTrong',
      key: 'TyTrong',
      className: 'report-value',
      width: 220,
      render: (val) => {
        const percent = Number(val || 0);
        return <Progress percent={percent} size="small" format={(p) => `${Number(p || 0).toFixed(2)}%`} />;
      },
    },
  ];

  const hasLiveData = !liveError && liveOccupancy !== null && typeof liveOccupancy.KhachHienTai === 'number';
  const liveCount = hasLiveData ? liveOccupancy.KhachHienTai : '—';
  const liveRate = hasLiveData ? Number(liveOccupancy.TyLeHienTai || 0) : 0;
  const liveOverload = hasLiveData && liveRate >= 90;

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
                Thời gian xử lý báo cáo: {revenueLatencyMs} ms
              </Tag>
            )}
          </Space>

          {revenueError && <Alert type="error" showIcon message={revenueError} />}

          <Row className="report-metrics" gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title="Tổng doanh thu (Đã thanh toán)"
                  value={branchSummary.totalRevenue}
                  formatter={formatDongAmount}
                  prefix={<DollarOutlined style={{ color: '#1677ff' }} />}
                  suffix="₫"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title="Biến động kỳ gần nhất"
                  value={
                    branchSummary.latestGrowthPct !== null ? Math.abs(branchSummary.latestGrowthPct) : '—'
                  }
                  precision={branchSummary.latestGrowthPct !== null ? 1 : undefined}
                  prefix={
                    branchSummary.latestGrowthPct === null ? (
                      <RiseOutlined />
                    ) : branchSummary.latestGrowthPct >= 0 ? (
                      <ArrowUpOutlined />
                    ) : (
                      <ArrowDownOutlined />
                    )
                  }
                  suffix={branchSummary.latestGrowthPct !== null ? '%' : ''}
                  valueStyle={
                    branchSummary.latestGrowthPct === null
                      ? undefined
                      : { color: branchSummary.latestGrowthPct >= 0 ? '#3f8600' : '#cf1322' }
                  }
                />
                <Text type="secondary" style={{ fontSize: 13 }}>
                  {branchSummary.latestPeriodLabel || 'Cần tối thiểu 2 kỳ để so sánh'}
                </Text>
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title="Tổng số hóa đơn"
                  value={branchSummary.totalInvoices}
                  prefix={<FileTextOutlined style={{ color: '#13c2c2' }} />}
                />
                <Text type="secondary" style={{ fontSize: 13 }}>
                  TB/HĐ: {formatVnd(branchSummary.avgInvoiceValue)}
                </Text>
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title={`Kỳ đạt đỉnh (${branchSummary.peakPeriod})`}
                  value={branchSummary.peakRevenue}
                  formatter={formatDongAmount}
                  prefix={<TrophyOutlined style={{ color: '#faad14' }} />}
                  suffix="₫"
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={16}>
              <RevenueTrendChart data={revenueData.theoKy} loading={revenueLoading} />
            </Col>
            <Col xs={24} xl={8}>
              <PaymentMixDonutChart data={revenueData.theoHinhThuc} loading={revenueLoading} />
            </Col>
          </Row>

          <Card size="small" title="Chi tiết doanh thu theo kỳ">
            <Table
              scroll={{ x: 'max-content' }}
              rowKey={(record) => `${record.MaCN}-${record.KyBatDau}`}
              columns={periodColumns}
              dataSource={periodRowsWithGrowth}
              loading={revenueLoading}
              pagination={{ pageSize: 10 }}
              locale={{
                emptyText: (
                  <Empty description="Không có dữ liệu doanh thu theo kỳ trong khoảng ngày đã chọn" />
                ),
              }}
            />
          </Card>

          <Card size="small" title="Chi tiết doanh thu theo hình thức thanh toán">
            <Table
              scroll={{ x: 'max-content' }}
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
                      Thời gian xử lý báo cáo: {systemLatencyMs} ms
                    </Tag>
                  )}
                </Space>

                {systemError && <Alert type="error" showIcon message={systemError} />}

                <Row className="report-metrics" gutter={[16, 16]}>
                  <Col xs={24} sm={8}>
                    <Card size="small">
                      <Statistic
                        title="Tổng doanh thu toàn chuỗi"
                        value={systemSummary.totalRevenue}
                        formatter={formatDongAmount}
                        prefix={<DollarOutlined style={{ color: '#1677ff' }} />}
                        suffix="₫"
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card size="small">
                      <Statistic
                        title="Tổng số hóa đơn toàn chuỗi"
                        value={systemSummary.totalInvoices}
                        prefix={<FileTextOutlined style={{ color: '#13c2c2' }} />}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Card size="small">
                      <Statistic
                        title="Chi nhánh dẫn đầu (#1)"
                        value={systemSummary.leaderShare}
                        precision={2}
                        prefix={<TrophyOutlined style={{ color: '#faad14' }} />}
                        suffix="% toàn chuỗi"
                      />
                      <Text type="secondary" ellipsis style={{ fontSize: 13, display: 'block' }}>
                        {systemSummary.leaderName}
                      </Text>
                    </Card>
                  </Col>
                </Row>

                <SystemBranchBarChart data={systemRows} loading={systemLoading} />

                <Card size="small" title="Xếp hạng doanh thu theo chi nhánh">
                  <Table
                    scroll={{ x: 'max-content' }}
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
            message="Cách đọc số khách theo khung giờ"
            description={
              <span>
                <strong>Lượt vào</strong> là số lần khách quét thẻ vào phòng tập trong khung giờ đã chọn.{' '}
                <strong>Đang có mặt</strong> tính cả những khách đã vào từ trước và vẫn còn tập trong khung
                giờ này. Khi tỷ lệ lấp đầy đạt <strong>90% trở lên</strong>, báo cáo hiển thị cảnh báo màu đỏ.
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
                onClick={() => {
                  fetchOccupancy();
                  fetchLiveOccupancy();
                }}
                loading={occupancyLoading || liveLoading}
                disabled={!(isChainManager ? occupancyMaCN : lockedMaCN)}
              >
                Xem lấp đầy
              </Button>
            </Space>
            {occupancyLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                Thời gian xử lý báo cáo: {occupancyLatencyMs} ms
              </Tag>
            )}
          </Space>

          {occupancyError && <Alert type="error" showIcon message={occupancyError} />}

          <Row className="report-metrics" gutter={[16, 16]}>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small" loading={liveLoading}>
                <Statistic
                  title={
                    <Space size={6}>
                      <Badge status={!hasLiveData ? 'warning' : liveOverload ? 'error' : 'processing'} />
                      <span>Khách hiện tại</span>
                    </Space>
                  }
                  value={liveCount}
                  prefix={
                    <UserOutlined
                      style={{
                        color: !hasLiveData ? '#8c8c8c' : liveOverload ? '#cf1322' : '#52c41a',
                      }}
                    />
                  }
                  suffix={hasLiveData ? `/ ${occupancySummary.capacity}` : ''}
                  valueStyle={
                    !hasLiveData
                      ? { color: '#8c8c8c' }
                      : liveOverload
                        ? { color: '#cf1322' }
                        : { color: '#389e0d' }
                  }
                />
                {liveError ? (
                  <Text type="danger" style={{ fontSize: 13 }}>
                    Chưa tải được dữ liệu
                  </Text>
                ) : hasLiveData ? (
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    Đang lấp đầy: <strong>{liveRate.toFixed(1)}%</strong>
                    <br />
                    Bao gồm cả khách vào từ hôm trước và chưa quét thẻ ra.
                  </Text>
                ) : (
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    Chưa có dữ liệu
                  </Text>
                )}
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title="Sức chứa"
                  value={occupancySummary.capacity}
                  prefix={<TeamOutlined style={{ color: '#1677ff' }} />}
                  suffix="khách"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title="Tổng lượt khách"
                  value={occupancySummary.totalEntries}
                  prefix={<BarChartOutlined style={{ color: '#13c2c2' }} />}
                  suffix="lượt"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12} xl={6}>
              <Card size="small">
                <Statistic
                  title={`Cao điểm (${occupancySummary.peakSlot})`}
                  value={occupancySummary.peakRate}
                  precision={2}
                  prefix={
                    <FireOutlined
                      style={{ color: occupancySummary.peakRate >= 90 ? '#cf1322' : '#fa8c16' }}
                    />
                  }
                  suffix="%"
                  valueStyle={occupancySummary.peakRate >= 90 ? { color: '#cf1322' } : undefined}
                />
              </Card>
            </Col>
          </Row>

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={16}>
              <OccupancyHourlyChart data={occupancyRows} loading={occupancyLoading} />
            </Col>
            <Col xs={24} xl={8}>
              <OccupancyPeakBreakdownChart data={occupancyRows} loading={occupancyLoading} />
            </Col>
          </Row>

          <Card size="small" title="Chi tiết mật độ check-in & tỷ lệ lấp đầy theo khung giờ">
            <Table
              scroll={{ x: 'max-content' }}
              rowKey="KhungGio"
              columns={occupancyColumns}
              dataSource={occupancyRows}
              loading={occupancyLoading}
              pagination={false}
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
    <section className="report-page">
      <Space direction="vertical" size="small" style={{ width: '100%', marginBottom: 16 }}>
        <Space align="center">
          <Title className="page-title" level={1} style={{ margin: 0 }}>
            Báo cáo vận hành
          </Title>
        </Space>
        <Text type="secondary">Doanh thu được tính vào ngày khách thanh toán hóa đơn.</Text>
      </Space>

      <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
    </section>
  );
}
