import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Input,
  InputNumber,
  Rate,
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
  ClockCircleOutlined,
  DollarOutlined,
  FireOutlined,
  ReloadOutlined,
  ShoppingOutlined,
  TrophyOutlined,
  UserOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { RangePicker } = DatePicker;
const { Title, Text } = Typography;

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

export default function AnalyticsReportPage() {
  const { user } = useAuth();
  const isChainManager = user?.chucVu === ROLE.CHAIN_MANAGER;
  const lockedMaCN = !isChainManager ? user?.maCN || '' : '';

  const [activeTab, setActiveTab] = useState('best-sellers');
  const [branches, setBranches] = useState([]);
  const [branchError, setBranchError] = useState('');

  // Tab 1: Bán chạy (F33)
  const [bestRange, setBestRange] = useState(getDefaultDateRange);
  const [bestMaCN, setBestMaCN] = useState(lockedMaCN);
  const [topN, setTopN] = useState(10);
  const [bestData, setBestData] = useState({ sanPham: [], goi: [] });
  const [bestLoading, setBestLoading] = useState(false);
  const [bestError, setBestError] = useState('');
  const [bestLatencyMs, setBestLatencyMs] = useState(null);

  // Tab 2: Tồn kho thấp (F34 - bắt buộc MaCN)
  const [stockMaCN, setStockMaCN] = useState(lockedMaCN);
  const [stockRows, setStockRows] = useState([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState('');
  const [stockLatencyMs, setStockLatencyMs] = useState(null);

  // Tab 3: Hiệu suất HLV (F35 - bắt buộc MaCN)
  const [trainerRange, setTrainerRange] = useState(getDefaultDateRange);
  const [trainerMaCN, setTrainerMaCN] = useState(lockedMaCN);
  const [trainerMaHLV, setTrainerMaHLV] = useState('');
  const [trainerRows, setTrainerRows] = useState([]);
  const [trainerLoading, setTrainerLoading] = useState(false);
  const [trainerError, setTrainerError] = useState('');
  const [trainerLatencyMs, setTrainerLatencyMs] = useState(null);

  // Chống race condition cho cả 3 tab (AbortController + request ID tăng dần)
  const bestAbortRef = useRef(null);
  const bestReqIdRef = useRef(0);
  const stockAbortRef = useRef(null);
  const stockReqIdRef = useRef(0);
  const trainerAbortRef = useRef(null);
  const trainerReqIdRef = useRef(0);

  useEffect(() => {
    return () => {
      bestAbortRef.current?.abort();
      stockAbortRef.current?.abort();
      trainerAbortRef.current?.abort();
    };
  }, []);

  // Nạp danh sách chi nhánh cho Select
  useEffect(() => {
    let cancelled = false;
    setBranchError('');

    if (!isChainManager) {
      setBestMaCN(lockedMaCN);
      setStockMaCN(lockedMaCN);
      setTrainerMaCN(lockedMaCN);
    }

    const loadBranches = async () => {
      try {
        const res = await api.get('/reports/branches');
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : [];
        setBranches(list);
        if (isChainManager && list.length > 0) {
          const firstMaCN = list[0].MaCN;
          setStockMaCN((prev) => prev || firstMaCN);
          setTrainerMaCN((prev) => prev || firstMaCN);
        }
      } catch (err) {
        if (!cancelled) {
          setBranchError(err?.message || 'Không thể tải danh sách chi nhánh.');
          if (!isChainManager && lockedMaCN) {
            setBranches([{ MaCN: lockedMaCN, TenCN: lockedMaCN }]);
          }
        }
      }
    };

    loadBranches();
    return () => {
      cancelled = true;
    };
  }, [isChainManager, lockedMaCN]);

  const branchOnlyOptions = useMemo(
    () =>
      branches.map((b) => ({
        value: b.MaCN,
        label: b.TenCN && b.TenCN !== b.MaCN ? `${b.MaCN} - ${b.TenCN}` : b.MaCN,
      })),
    [branches]
  );

  const bestSellerBranchOptions = useMemo(() => {
    if (!isChainManager) return branchOnlyOptions;
    return [{ value: '', label: 'Toàn chuỗi' }, ...branchOnlyOptions];
  }, [isChainManager, branchOnlyOptions]);

  // Gọi F33: Bán chạy
  const fetchBestSellers = useCallback(async () => {
    if (!bestRange?.[0] || !bestRange?.[1]) return;
    const targetMaCN = isChainManager ? bestMaCN : lockedMaCN;
    if (!isChainManager && !targetMaCN) return;

    const validTopN = Number(topN);
    if (!Number.isInteger(validTopN) || validTopN < 1 || validTopN > 50) {
      bestAbortRef.current?.abort();
      bestReqIdRef.current += 1;
      setBestLoading(false);
      setBestError('topN phải là số nguyên từ 1 đến 50.');
      return;
    }

    bestAbortRef.current?.abort();
    const controller = new AbortController();
    bestAbortRef.current = controller;
    const reqId = ++bestReqIdRef.current;

    setBestLoading(true);
    setBestError('');
    try {
      const params = {
        tuNgay: bestRange[0].format('YYYY-MM-DD'),
        denNgay: bestRange[1].format('YYYY-MM-DD'),
        topN: validTopN,
      };
      if (targetMaCN) {
        params.MaCN = targetMaCN;
      }
      const res = await api.get('/reports/best-sellers', {
        params,
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== bestReqIdRef.current) return;
      setBestData({
        sanPham: Array.isArray(res.data?.sanPham) ? res.data.sanPham : [],
        goi: Array.isArray(res.data?.goi) ? res.data.goi : [],
      });
      setBestLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== bestReqIdRef.current) return;
      setBestData({ sanPham: [], goi: [] });
      setBestLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setBestError(err?.message || 'Không thể tải báo cáo bán chạy.');
    } finally {
      if (!controller.signal.aborted && reqId === bestReqIdRef.current) {
        setBestLoading(false);
      }
    }
  }, [isChainManager, lockedMaCN, bestMaCN, bestRange, topN]);

  // Gọi F34: Tồn kho thấp (bắt buộc chọn chi nhánh)
  const fetchLowStock = useCallback(async () => {
    const targetMaCN = isChainManager ? stockMaCN : lockedMaCN;
    if (!targetMaCN) return;

    stockAbortRef.current?.abort();
    const controller = new AbortController();
    stockAbortRef.current = controller;
    const reqId = ++stockReqIdRef.current;

    setStockLoading(true);
    setStockError('');
    try {
      const res = await api.get('/reports/low-stock', {
        params: { MaCN: targetMaCN },
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== stockReqIdRef.current) return;
      setStockRows(Array.isArray(res.data) ? res.data : []);
      setStockLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== stockReqIdRef.current) return;
      setStockRows([]);
      setStockLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setStockError(err?.message || 'Không thể tải báo cáo tồn kho thấp.');
    } finally {
      if (!controller.signal.aborted && reqId === stockReqIdRef.current) {
        setStockLoading(false);
      }
    }
  }, [isChainManager, lockedMaCN, stockMaCN]);

  // Gọi F35: Hiệu suất HLV (bắt buộc chọn chi nhánh)
  const fetchTrainerPerformance = useCallback(async () => {
    if (!trainerRange?.[0] || !trainerRange?.[1]) return;
    const targetMaCN = isChainManager ? trainerMaCN : lockedMaCN;
    if (!targetMaCN) return;

    trainerAbortRef.current?.abort();
    const controller = new AbortController();
    trainerAbortRef.current = controller;
    const reqId = ++trainerReqIdRef.current;

    setTrainerLoading(true);
    setTrainerError('');
    try {
      const params = {
        MaCN: targetMaCN,
        tuNgay: trainerRange[0].format('YYYY-MM-DD'),
        denNgay: trainerRange[1].format('YYYY-MM-DD'),
      };
      const cleanMaHLV = trainerMaHLV.trim();
      if (cleanMaHLV) {
        params.MaHLV = cleanMaHLV;
      }
      const res = await api.get('/reports/trainer-performance', {
        params,
        signal: controller.signal,
      });
      if (controller.signal.aborted || reqId !== trainerReqIdRef.current) return;
      setTrainerRows(Array.isArray(res.data) ? res.data : []);
      setTrainerLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      if (controller.signal.aborted || reqId !== trainerReqIdRef.current) return;
      setTrainerRows([]);
      setTrainerLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setTrainerError(err?.message || 'Không thể tải báo cáo hiệu suất HLV.');
    } finally {
      if (!controller.signal.aborted && reqId === trainerReqIdRef.current) {
        setTrainerLoading(false);
      }
    }
  }, [isChainManager, lockedMaCN, trainerMaCN, trainerRange, trainerMaHLV]);

  useEffect(() => {
    if (activeTab === 'best-sellers') {
      fetchBestSellers();
    } else if (activeTab === 'low-stock') {
      fetchLowStock();
    } else if (activeTab === 'trainer-performance') {
      fetchTrainerPerformance();
    }
  }, [activeTab, fetchBestSellers, fetchLowStock, fetchTrainerPerformance]);

  const bestSummary = useMemo(() => {
    const productRevenue = bestData.sanPham.reduce((acc, item) => acc + Number(item.DoanhThuSauGiam || 0), 0);
    const packageRevenue = bestData.goi.reduce((acc, item) => acc + Number(item.DoanhThuSauGiam || 0), 0);
    return {
      productRevenue: Number(productRevenue.toFixed(2)),
      packageRevenue: Number(packageRevenue.toFixed(2)),
    };
  }, [bestData]);

  const stockSummary = useMemo(() => {
    const total = stockRows.length;
    const outOfStock = stockRows.filter((r) => Number(r.SoLuongTon) === 0).length;
    const belowThreshold = stockRows.filter((r) => Number(r.SoLuongTon) < Number(r.SoLuongToiThieu)).length;
    const atThreshold = stockRows.filter((r) => Number(r.SoLuongTon) === Number(r.SoLuongToiThieu)).length;
    return { total, outOfStock, belowThreshold, atThreshold };
  }, [stockRows]);

  const trainerSummary = useMemo(() => {
    const totalSessions = trainerRows.reduce((acc, item) => acc + Number(item.SoBuoiHoanThanh || 0), 0);
    const totalRatings = trainerRows.reduce((acc, item) => acc + Number(item.SoLuotDanhGia || 0), 0);
    return { trainerCount: trainerRows.length, totalSessions, totalRatings };
  }, [trainerRows]);

  const productColumns = [
    {
      title: '#',
      key: 'rank',
      width: 60,
      align: 'center',
      render: (_val, _record, index) => <Tag color={index < 3 ? 'volcano' : 'default'}>#{index + 1}</Tag>,
    },
    { title: 'Mã SP', dataIndex: 'MaSP', key: 'MaSP', width: 105 },
    { title: 'Tên sản phẩm', dataIndex: 'TenSP', key: 'TenSP' },
    {
      title: 'Loại SP',
      dataIndex: 'LoaiSP',
      key: 'LoaiSP',
      width: 170,
      render: (val) => <Tag>{val}</Tag>,
    },
    {
      title: 'Số lượng bán',
      dataIndex: 'SoLuongBan',
      key: 'SoLuongBan',
      align: 'right',
      width: 130,
      render: (val) => <Text strong>{Number(val || 0).toLocaleString('vi-VN')}</Text>,
    },
    {
      title: 'Doanh thu sau giảm',
      dataIndex: 'DoanhThuSauGiam',
      key: 'DoanhThuSauGiam',
      align: 'right',
      width: 185,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
  ];

  const packageColumns = [
    {
      title: '#',
      key: 'rank',
      width: 60,
      align: 'center',
      render: (_val, _record, index) => <Tag color={index < 3 ? 'gold' : 'default'}>#{index + 1}</Tag>,
    },
    { title: 'Mã gói', dataIndex: 'MaGoi', key: 'MaGoi', width: 105 },
    { title: 'Tên gói dịch vụ', dataIndex: 'TenGoi', key: 'TenGoi' },
    {
      title: 'Loại gói',
      dataIndex: 'LoaiGoi',
      key: 'LoaiGoi',
      width: 130,
      render: (val) => <Tag color="blue">{val}</Tag>,
    },
    {
      title: 'Số lượt bán',
      dataIndex: 'SoLuotBan',
      key: 'SoLuotBan',
      align: 'right',
      width: 130,
      render: (val) => <Text strong>{Number(val || 0).toLocaleString('vi-VN')}</Text>,
    },
    {
      title: 'Doanh thu sau giảm',
      dataIndex: 'DoanhThuSauGiam',
      key: 'DoanhThuSauGiam',
      align: 'right',
      width: 185,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
  ];

  const stockColumns = [
    { title: 'Mã SP', dataIndex: 'MaSP', key: 'MaSP', width: 100 },
    { title: 'Tên sản phẩm', dataIndex: 'TenSP', key: 'TenSP' },
    { title: 'Loại SP', dataIndex: 'LoaiSP', key: 'LoaiSP', width: 165 },
    {
      title: 'Tồn hiện tại',
      dataIndex: 'SoLuongTon',
      key: 'SoLuongTon',
      align: 'right',
      width: 115,
      render: (val, record) => (
        <Text strong type={Number(val) < Number(record.SoLuongToiThieu) ? 'danger' : 'warning'}>
          {val}
        </Text>
      ),
    },
    { title: 'Định mức tối thiểu', dataIndex: 'SoLuongToiThieu', key: 'SoLuongToiThieu', align: 'right', width: 145 },
    { title: 'Tồn tối đa', dataIndex: 'SoLuongToiDa', key: 'SoLuongToiDa', align: 'right', width: 110 },
    {
      title: 'Thiếu hụt',
      dataIndex: 'ThieuHut',
      key: 'ThieuHut',
      align: 'right',
      width: 105,
      render: (val) => <Text strong type={Number(val) > 0 ? 'danger' : undefined}>{val}</Text>,
    },
    {
      title: 'Mức cảnh báo',
      key: 'status',
      align: 'center',
      width: 145,
      render: (_val, record) =>
        Number(record.SoLuongTon) === Number(record.SoLuongToiThieu) ? (
          <Tag color="warning">Bằng định mức</Tag>
        ) : (
          <Tag color="error">Dưới định mức</Tag>
        ),
    },
  ];

  const trainerColumns = [
    { title: 'Mã HLV', dataIndex: 'MaHLV', key: 'MaHLV', width: 110, render: (v) => <Text strong>{v}</Text> },
    { title: 'Họ tên HLV', dataIndex: 'HoTen', key: 'HoTen' },
    { title: 'Chuyên môn', dataIndex: 'ChuyenMon', key: 'ChuyenMon', width: 180, render: (v) => v || '-' },
    {
      title: 'Số buổi hoàn thành',
      dataIndex: 'SoBuoiHoanThanh',
      key: 'SoBuoiHoanThanh',
      align: 'right',
      width: 160,
      render: (val) => <Text strong>{val}</Text>,
    },
    {
      title: 'Số lượt đánh giá',
      dataIndex: 'SoLuotDanhGia',
      key: 'SoLuotDanhGia',
      align: 'right',
      width: 145,
    },
    {
      title: 'Điểm đánh giá TB',
      dataIndex: 'DiemDanhGiaTB',
      key: 'DiemDanhGiaTB',
      width: 240,
      render: (val) =>
        val === null || val === undefined ? (
          <Text type="secondary">Chưa có đánh giá</Text>
        ) : (
          <Space size="small">
            <Rate disabled allowHalf value={Number(val)} style={{ fontSize: 15 }} />
            <Text strong>{Number(val).toFixed(2)}</Text>
          </Space>
        ),
    },
  ];

  const tabItems = [
    {
      key: 'best-sellers',
      label: (
        <span>
          <FireOutlined /> Bán chạy
        </span>
      ),
      children: (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <RangePicker
                value={bestRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) setBestRange(dates);
                }}
                format="DD/MM/YYYY"
                allowClear={false}
              />
              <Select
                value={bestMaCN}
                onChange={setBestMaCN}
                options={bestSellerBranchOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 260 }}
              />
              <Space size="small">
                <Text>Top N:</Text>
                <InputNumber
                  min={1}
                  max={50}
                  value={topN}
                  onChange={(v) => setTopN(v || 10)}
                  style={{ width: 76 }}
                />
              </Space>
              <Button type="primary" icon={<ReloadOutlined />} onClick={fetchBestSellers} loading={bestLoading}>
                Xem báo cáo
              </Button>
            </Space>
            {bestLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                Thời gian thực thi: {bestLatencyMs} ms
              </Tag>
            )}
          </Space>

          {bestError && <Alert type="error" showIcon message={bestError} />}

          <Row gutter={16}>
            <Col xs={24} sm={12}>
              <Card size="small">
                <Statistic
                  title={`Doanh thu sau giảm Top ${bestData.sanPham.length} Sản phẩm`}
                  value={bestSummary.productRevenue}
                  precision={2}
                  prefix={<ShoppingOutlined />}
                  suffix="đ"
                />
              </Card>
            </Col>
            <Col xs={24} sm={12}>
              <Card size="small">
                <Statistic
                  title={`Doanh thu sau giảm Top ${bestData.goi.length} Gói dịch vụ`}
                  value={bestSummary.packageRevenue}
                  precision={2}
                  prefix={<DollarOutlined />}
                  suffix="đ"
                />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Top Sản phẩm bán chạy (Xếp theo số lượng giảm dần)">
            <Table
              rowKey="MaSP"
              columns={productColumns}
              dataSource={bestData.sanPham}
              loading={bestLoading}
              pagination={false}
              locale={{
                emptyText: <Empty description="Không có dữ liệu sản phẩm bán ra trong kỳ đã chọn" />,
              }}
            />
          </Card>

          <Card size="small" title="Top Gói dịch vụ bán chạy (Gồm gia hạn, loại gói Đã hủy)">
            <Table
              rowKey="MaGoi"
              columns={packageColumns}
              dataSource={bestData.goi}
              loading={bestLoading}
              pagination={false}
              locale={{
                emptyText: <Empty description="Không có dữ liệu gói dịch vụ bán ra trong kỳ đã chọn" />,
              }}
            />
          </Card>
        </Space>
      ),
    },
    {
      key: 'low-stock',
      label: (
        <span>
          <WarningOutlined /> Tồn kho thấp
        </span>
      ),
      children: (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="warning"
            showIcon
            message="Cảnh báo tồn kho thấp (F34)"
            description="Hiển thị các sản phẩm Đang bán có SoLuongTon <= SoLuongToiThieu (bao gồm cả sản phẩm bằng định mức), xếp thiếu nhiều nhất lên đầu. Dòng có tồn bằng 0 được tô đỏ nổi bật."
          />

          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <Select
                value={stockMaCN || undefined}
                onChange={setStockMaCN}
                options={branchOnlyOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 260 }}
              />
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={fetchLowStock}
                loading={stockLoading}
                disabled={!(isChainManager ? stockMaCN : lockedMaCN)}
              >
                Làm mới
              </Button>
            </Space>
            {stockLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                Thời gian thực thi: {stockLatencyMs} ms
              </Tag>
            )}
          </Space>

          {stockError && <Alert type="error" showIcon message={stockError} />}

          <Row gutter={16}>
            <Col xs={24} sm={6}>
              <Card size="small">
                <Statistic title="Tổng mặt hàng cảnh báo" value={stockSummary.total} />
              </Card>
            </Col>
            <Col xs={24} sm={6}>
              <Card size="small">
                <Statistic
                  title="Hết hàng (tồn = 0)"
                  value={stockSummary.outOfStock}
                  valueStyle={stockSummary.outOfStock > 0 ? { color: '#cf1322' } : undefined}
                />
              </Card>
            </Col>
            <Col xs={24} sm={6}>
              <Card size="small">
                <Statistic
                  title="Dưới định mức"
                  value={stockSummary.belowThreshold}
                  valueStyle={stockSummary.belowThreshold > 0 ? { color: '#cf1322' } : undefined}
                />
              </Card>
            </Col>
            <Col xs={24} sm={6}>
              <Card size="small">
                <Statistic
                  title="Bằng định mức"
                  value={stockSummary.atThreshold}
                  valueStyle={stockSummary.atThreshold > 0 ? { color: '#d46b08' } : undefined}
                />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Danh sách sản phẩm tồn kho thấp tại chi nhánh">
            <Table
              rowKey={(record) => `${record.MaCN}-${record.MaSP}`}
              columns={stockColumns}
              dataSource={stockRows}
              loading={stockLoading}
              pagination={{ pageSize: 15 }}
              scroll={{ x: 920 }}
              onRow={(record) =>
                Number(record.SoLuongTon) === 0
                  ? { style: { backgroundColor: '#fff1f0' } }
                  : {}
              }
              locale={{
                emptyText: <Empty description="Không có sản phẩm nào dưới hoặc bằng định mức tại chi nhánh này" />,
              }}
            />
          </Card>
        </Space>
      ),
    },
    {
      key: 'trainer-performance',
      label: (
        <span>
          <TrophyOutlined /> Hiệu suất HLV
        </span>
      ),
      children: (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            message="Quy tắc thống kê hiệu suất HLV (F35)"
            description="Chỉ tính buổi tập có trạng thái Đã hoàn thành và lọc theo LICH_HEN_PT.MaCN (chi nhánh nơi diễn ra buổi tập), kể cả khi HLV đã điều chuyển sang chi nhánh khác. Điểm TB chỉ tính trên các buổi đã có đánh giá."
          />

          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <RangePicker
                value={trainerRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) setTrainerRange(dates);
                }}
                format="DD/MM/YYYY"
                allowClear={false}
              />
              <Select
                value={trainerMaCN || undefined}
                onChange={setTrainerMaCN}
                options={branchOnlyOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 260 }}
              />
              <Input
                value={trainerMaHLV}
                onChange={(e) => setTrainerMaHLV(e.target.value)}
                onPressEnter={fetchTrainerPerformance}
                placeholder="Mã HLV tùy chọn (VD: NV0013)"
                allowClear
                prefix={<UserOutlined />}
                style={{ width: 230 }}
              />
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={fetchTrainerPerformance}
                loading={trainerLoading}
                disabled={!(isChainManager ? trainerMaCN : lockedMaCN)}
              >
                Xem hiệu suất
              </Button>
            </Space>
            {trainerLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                Thời gian thực thi: {trainerLatencyMs} ms
              </Tag>
            )}
          </Space>

          {trainerError && <Alert type="error" showIcon message={trainerError} />}

          <Row gutter={16}>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Số HLV có buổi hoàn thành" value={trainerSummary.trainerCount} />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Tổng buổi hoàn thành" value={trainerSummary.totalSessions} suffix="buổi" />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Tổng lượt đánh giá" value={trainerSummary.totalRatings} suffix="lượt" />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Bảng hiệu suất huấn luyện viên">
            <Table
              rowKey="MaHLV"
              columns={trainerColumns}
              dataSource={trainerRows}
              loading={trainerLoading}
              pagination={{ pageSize: 15 }}
              scroll={{ x: 920 }}
              locale={{
                emptyText: <Empty description="Không có buổi tập hoàn thành phù hợp trong kỳ đã chọn" />,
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
          <Tag color="geekblue">SCR-72</Tag>
          <Title level={4} style={{ margin: 0 }}>
            Top Gói/Sản phẩm, Cảnh báo Kho &amp; Hiệu suất HLV
          </Title>
        </Space>
        <Text type="secondary">
          Chức năng: F33, F34, F35 · Chỉ tính hóa đơn Đã thanh toán theo NgayThanhToan và buổi tập Đã hoàn thành theo chi nhánh thực tế.
        </Text>
      </Space>

      {branchError && <Alert type="warning" showIcon message={branchError} style={{ marginBottom: 16 }} />}

      <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
    </Card>
  );
}
