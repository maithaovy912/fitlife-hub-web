import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Input,
  InputNumber,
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
  StarOutlined,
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
  const [branchOptions, setBranchOptions] = useState([]);

  // Tab 1: Bán chạy (F33)
  const [bestRange, setBestRange] = useState(getDefaultDateRange);
  const [bestMaCN, setBestMaCN] = useState(lockedMaCN);
  const [topN, setTopN] = useState(10);
  const [bestData, setBestData] = useState({ sanPham: [], goi: [] });
  const [bestLoading, setBestLoading] = useState(false);
  const [bestError, setBestError] = useState('');
  const [bestLatencyMs, setBestLatencyMs] = useState(null);

  // Tab 2: Tồn kho thấp (F34)
  const [stockMaCN, setStockMaCN] = useState(lockedMaCN);
  const [stockRows, setStockRows] = useState([]);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState('');
  const [stockLatencyMs, setStockLatencyMs] = useState(null);

  // Tab 3: Hiệu suất HLV (F35)
  const [trainerRange, setTrainerRange] = useState(getDefaultDateRange);
  const [trainerMaCN, setTrainerMaCN] = useState(lockedMaCN);
  const [trainerMaHLV, setTrainerMaHLV] = useState('');
  const [trainerRows, setTrainerRows] = useState([]);
  const [trainerLoading, setTrainerLoading] = useState(false);
  const [trainerError, setTrainerError] = useState('');
  const [trainerLatencyMs, setTrainerLatencyMs] = useState(null);

  // Đồng bộ chi nhánh theo phân quyền
  useEffect(() => {
    if (!isChainManager) {
      setBestMaCN(lockedMaCN);
      setStockMaCN(lockedMaCN);
      setTrainerMaCN(lockedMaCN);
      setBranchOptions(lockedMaCN ? [{ value: lockedMaCN, label: lockedMaCN }] : []);
      return;
    }

    let cancelled = false;
    const loadBranches = async () => {
      try {
        const today = dayjs().format('YYYY-MM-DD');
        const res = await api.get('/reports/revenue/system', {
          params: { tuNgay: today, denNgay: today },
        });
        if (cancelled) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        const options = [
          { value: '', label: 'Toàn hệ thống (Tất cả chi nhánh)' },
          ...rows.map((row) => ({
            value: row.MaCN,
            label: `${row.MaCN} - ${row.TenCN}`,
          })),
        ];
        setBranchOptions(options);
      } catch {
        if (!cancelled) {
          setBranchOptions([{ value: '', label: 'Toàn hệ thống (Tất cả chi nhánh)' }]);
        }
      }
    };

    loadBranches();
    return () => {
      cancelled = true;
    };
  }, [isChainManager, lockedMaCN]);

  // Gọi F33: Bán chạy
  const fetchBestSellers = useCallback(async () => {
    if (!bestRange?.[0] || !bestRange?.[1]) return;
    const targetMaCN = isChainManager ? bestMaCN : lockedMaCN;
    if (!isChainManager && !targetMaCN) return;

    const validTopN = Number(topN);
    if (!Number.isInteger(validTopN) || validTopN < 1 || validTopN > 50) {
      setBestError('topN phải là số nguyên từ 1 đến 50.');
      return;
    }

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
      const res = await api.get('/reports/best-sellers', { params });
      setBestData({
        sanPham: Array.isArray(res.data?.sanPham) ? res.data.sanPham : [],
        goi: Array.isArray(res.data?.goi) ? res.data.goi : [],
      });
      setBestLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      setBestData({ sanPham: [], goi: [] });
      setBestLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setBestError(err?.message || 'Không thể tải báo cáo sản phẩm và gói bán chạy.');
    } finally {
      setBestLoading(false);
    }
  }, [isChainManager, lockedMaCN, bestMaCN, bestRange, topN]);

  // Gọi F34: Tồn kho thấp
  const fetchLowStock = useCallback(async () => {
    const targetMaCN = isChainManager ? stockMaCN : lockedMaCN;
    if (!isChainManager && !targetMaCN) return;

    setStockLoading(true);
    setStockError('');
    try {
      const params = {};
      if (targetMaCN) {
        params.MaCN = targetMaCN;
      }
      const res = await api.get('/reports/low-stock', { params });
      setStockRows(Array.isArray(res.data) ? res.data : []);
      setStockLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      setStockRows([]);
      setStockLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setStockError(err?.message || 'Không thể tải báo cáo cảnh báo tồn kho thấp.');
    } finally {
      setStockLoading(false);
    }
  }, [isChainManager, lockedMaCN, stockMaCN]);

  // Gọi F35: Hiệu suất HLV
  const fetchTrainerPerformance = useCallback(async () => {
    if (!trainerRange?.[0] || !trainerRange?.[1]) return;
    const targetMaCN = isChainManager ? trainerMaCN : lockedMaCN;
    if (!isChainManager && !targetMaCN) return;

    setTrainerLoading(true);
    setTrainerError('');
    try {
      const params = {
        tuNgay: trainerRange[0].format('YYYY-MM-DD'),
        denNgay: trainerRange[1].format('YYYY-MM-DD'),
      };
      if (targetMaCN) {
        params.MaCN = targetMaCN;
      }
      const cleanMaHLV = trainerMaHLV.trim();
      if (cleanMaHLV) {
        params.MaHLV = cleanMaHLV;
      }
      const res = await api.get('/reports/trainer-performance', { params });
      setTrainerRows(Array.isArray(res.data) ? res.data : []);
      setTrainerLatencyMs(typeof res.latencyMs === 'number' ? res.latencyMs : null);
    } catch (err) {
      setTrainerRows([]);
      setTrainerLatencyMs(typeof err?.latencyMs === 'number' ? err.latencyMs : null);
      setTrainerError(err?.message || 'Không thể tải báo cáo hiệu suất huấn luyện viên.');
    } finally {
      setTrainerLoading(false);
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
    const belowThreshold = stockRows.filter((r) => Number(r.SoLuongTon) < Number(r.SoLuongToiThieu)).length;
    const atThreshold = stockRows.filter((r) => Number(r.SoLuongTon) === Number(r.SoLuongToiThieu)).length;
    return { total, belowThreshold, atThreshold };
  }, [stockRows]);

  const trainerSummary = useMemo(() => {
    const totalSessions = trainerRows.reduce((acc, item) => acc + Number(item.SoBuoi || 0), 0);
    const totalRatings = trainerRows.reduce((acc, item) => acc + Number(item.SoLuotDanhGia || 0), 0);
    return {
      trainerCount: trainerRows.length,
      totalSessions,
      totalRatings,
    };
  }, [trainerRows]);

  const productColumns = [
    {
      title: '#',
      key: 'rank',
      width: 60,
      align: 'center',
      render: (_val, _record, index) => <Tag color={index < 3 ? 'volcano' : 'default'}>#{index + 1}</Tag>,
    },
    { title: 'Mã SP', dataIndex: 'MaSP', key: 'MaSP', width: 110 },
    { title: 'Tên sản phẩm', dataIndex: 'TenSP', key: 'TenSP' },
    {
      title: 'Loại SP',
      dataIndex: 'LoaiSP',
      key: 'LoaiSP',
      width: 170,
      render: (val) => <Tag>{val}</Tag>,
    },
    { title: 'Số lượng bán', dataIndex: 'SoLuongBan', key: 'SoLuongBan', align: 'right', width: 130 },
    {
      title: 'Doanh thu sau giảm',
      dataIndex: 'DoanhThuSauGiam',
      key: 'DoanhThuSauGiam',
      align: 'right',
      width: 190,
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
    { title: 'Mã gói', dataIndex: 'MaGoi', key: 'MaGoi', width: 110 },
    { title: 'Tên gói dịch vụ', dataIndex: 'TenGoi', key: 'TenGoi' },
    {
      title: 'Loại gói',
      dataIndex: 'LoaiGoi',
      key: 'LoaiGoi',
      width: 130,
      render: (val) => <Tag color="blue">{val}</Tag>,
    },
    { title: 'Số lượt bán', dataIndex: 'SoLuotBan', key: 'SoLuotBan', align: 'right', width: 130 },
    {
      title: 'Doanh thu sau giảm',
      dataIndex: 'DoanhThuSauGiam',
      key: 'DoanhThuSauGiam',
      align: 'right',
      width: 190,
      render: (val) => <Text strong>{formatCurrency(val)}</Text>,
    },
  ];

  const stockColumns = [
    ...(isChainManager && !stockMaCN
      ? [{ title: 'Chi nhánh', dataIndex: 'MaCN', key: 'MaCN', width: 110, render: (v) => <Tag>{v}</Tag> }]
      : []),
    { title: 'Mã SP', dataIndex: 'MaSP', key: 'MaSP', width: 100 },
    { title: 'Tên sản phẩm', dataIndex: 'TenSP', key: 'TenSP' },
    { title: 'Loại SP', dataIndex: 'LoaiSP', key: 'LoaiSP', width: 165 },
    {
      title: 'Tồn hiện tại',
      dataIndex: 'SoLuongTon',
      key: 'SoLuongTon',
      align: 'right',
      width: 120,
      render: (val, record) => (
        <Text strong type={Number(val) < Number(record.SoLuongToiThieu) ? 'danger' : 'warning'}>
          {val}
        </Text>
      ),
    },
    { title: 'Tồn tối thiểu', dataIndex: 'SoLuongToiThieu', key: 'SoLuongToiThieu', align: 'right', width: 125 },
    {
      title: 'Mức thiếu',
      dataIndex: 'SoLuongThieu',
      key: 'SoLuongThieu',
      align: 'center',
      width: 150,
      render: (val) =>
        Number(val) > 0 ? (
          <Tag color="error">Thiếu {val}</Tag>
        ) : (
          <Tag color="warning">Chạm ngưỡng (0)</Tag>
        ),
    },
    { title: 'Tồn tối đa', dataIndex: 'SoLuongToiDa', key: 'SoLuongToiDa', align: 'right', width: 110 },
    { title: 'Cập nhật', dataIndex: 'NgayCapNhat', key: 'NgayCapNhat', width: 120 },
  ];

  const trainerColumns = [
    { title: 'Mã HLV', dataIndex: 'MaHLV', key: 'MaHLV', width: 105, render: (v) => <Text strong>{v}</Text> },
    { title: 'Họ tên HLV', dataIndex: 'HoTen', key: 'HoTen' },
    { title: 'Chuyên môn', dataIndex: 'ChuyenMon', key: 'ChuyenMon', width: 170, render: (v) => v || '-' },
    {
      title: 'Chi nhánh dạy',
      dataIndex: 'MaCN',
      key: 'MaCN',
      width: 220,
      render: (val, record) => (
        <span>
          <Tag color="geekblue">{val}</Tag> {record.TenCN}
        </span>
      ),
    },
    {
      title: 'Số buổi hoàn thành',
      dataIndex: 'SoBuoi',
      key: 'SoBuoi',
      align: 'right',
      width: 155,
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
      title: 'Điểm TB',
      dataIndex: 'DiemTB',
      key: 'DiemTB',
      align: 'center',
      width: 130,
      render: (val) =>
        val === null || val === undefined ? (
          <Tag>Chưa có</Tag>
        ) : (
          <Tag color={Number(val) >= 4 ? 'green' : Number(val) >= 3 ? 'blue' : 'orange'} icon={<StarOutlined />}>
            {Number(val).toFixed(2)} / 5
          </Tag>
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
                options={branchOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 260 }}
              />
              <Space size="small">
                <Text>Top N:</Text>
                <InputNumber min={1} max={50} value={topN} onChange={(v) => setTopN(v || 10)} style={{ width: 75 }} />
              </Space>
              <Button type="primary" icon={<ReloadOutlined />} onClick={fetchBestSellers} loading={bestLoading}>
                Xem báo cáo
              </Button>
            </Space>
            {bestLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                latencyMs: {bestLatencyMs} ms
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

          <Card size="small" title="Top Sản phẩm bán chạy (Hóa đơn Đã thanh toán)">
            <Table
              rowKey="MaSP"
              columns={productColumns}
              dataSource={bestData.sanPham}
              loading={bestLoading}
              pagination={false}
              locale={{
                emptyText: <Empty description="Không có sản phẩm bán ra trong khoảng ngày đã chọn" />,
              }}
            />
          </Card>

          <Card size="small" title="Top Gói dịch vụ bán chạy (Loại gói Đã hủy)">
            <Table
              rowKey="MaGoi"
              columns={packageColumns}
              dataSource={bestData.goi}
              loading={bestLoading}
              pagination={false}
              locale={{
                emptyText: <Empty description="Không có gói dịch vụ bán ra trong khoảng ngày đã chọn" />,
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
            description="Chỉ thống kê sản phẩm có trạng thái Đang bán với SoLuongTon <= SoLuongToiThieu (bao gồm cả sản phẩm bằng đúng ngưỡng tối thiểu), sắp xếp mức thiếu nhiều nhất lên đầu."
          />

          <Space wrap align="center" style={{ justifyContent: 'space-between', width: '100%' }}>
            <Space wrap>
              <Select
                value={stockMaCN}
                onChange={setStockMaCN}
                options={branchOptions}
                disabled={!isChainManager}
                showSearch
                optionFilterProp="label"
                placeholder="Chọn chi nhánh"
                style={{ width: 260 }}
              />
              <Button type="primary" icon={<ReloadOutlined />} onClick={fetchLowStock} loading={stockLoading}>
                Làm mới
              </Button>
            </Space>
            {stockLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                latencyMs: {stockLatencyMs} ms
              </Tag>
            )}
          </Space>

          {stockError && <Alert type="error" showIcon message={stockError} />}

          <Row gutter={16}>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Tổng mặt hàng cần lưu ý" value={stockSummary.total} suffix="mặt hàng" />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic
                  title="Dưới ngưỡng tối thiểu"
                  value={stockSummary.belowThreshold}
                  valueStyle={stockSummary.belowThreshold > 0 ? { color: '#cf1322' } : undefined}
                  suffix="mặt hàng"
                />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic
                  title="Chạm ngưỡng tối thiểu"
                  value={stockSummary.atThreshold}
                  valueStyle={stockSummary.atThreshold > 0 ? { color: '#d46b08' } : undefined}
                  suffix="mặt hàng"
                />
              </Card>
            </Col>
          </Row>

          <Card size="small" title="Danh sách sản phẩm tồn kho thấp">
            <Table
              rowKey={(record) => `${record.MaCN}-${record.MaSP}`}
              columns={stockColumns}
              dataSource={stockRows}
              loading={stockLoading}
              pagination={{ pageSize: 15 }}
              scroll={{ x: 960 }}
              locale={{
                emptyText: <Empty description="Không có sản phẩm nào dưới hoặc bằng ngưỡng tồn kho tối thiểu" />,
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
            description="Chỉ tính các buổi tập có trạng thái Đã hoàn thành và lọc theo chi nhánh nơi dạy thực tế (LICH_HEN_PT.MaCN), không lọc theo chi nhánh hiện tại sau khi HLV điều chuyển. HLV chưa có đánh giá hiển thị Chưa có."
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
                value={trainerMaCN}
                onChange={setTrainerMaCN}
                options={branchOptions}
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
                placeholder="Lọc mã HLV (tùy chọn, VD: NV0013)"
                allowClear
                prefix={<UserOutlined />}
                style={{ width: 240 }}
              />
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                onClick={fetchTrainerPerformance}
                loading={trainerLoading}
              >
                Xem hiệu suất
              </Button>
            </Space>
            {trainerLatencyMs !== null && (
              <Tag icon={<ClockCircleOutlined />} color="cyan">
                latencyMs: {trainerLatencyMs} ms
              </Tag>
            )}
          </Space>

          {trainerError && <Alert type="error" showIcon message={trainerError} />}

          <Row gutter={16}>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Số dòng HLV theo chi nhánh dạy" value={trainerSummary.trainerCount} />
              </Card>
            </Col>
            <Col xs={24} sm={8}>
              <Card size="small">
                <Statistic title="Tổng số buổi hoàn thành" value={trainerSummary.totalSessions} suffix="buổi" />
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
              rowKey={(record) => `${record.MaHLV}-${record.MaCN}`}
              columns={trainerColumns}
              dataSource={trainerRows}
              loading={trainerLoading}
              pagination={{ pageSize: 15 }}
              scroll={{ x: 960 }}
              locale={{
                emptyText: <Empty description="Không có buổi tập hoàn thành phù hợp trong khoảng ngày đã chọn" />,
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
          Chức năng: F33, F34, F35 · Doanh thu bán chạy tính sau giảm giá trên hóa đơn Đã thanh toán.
        </Text>
      </Space>

      <Tabs activeKey={activeTab} onChange={setActiveTab} items={tabItems} />
    </Card>
  );
}
