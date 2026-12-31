import { PT_DURATION_MINUTES, pad2 } from './ptTime';
import { renderMember, renderTrainer, renderBookingStatus } from './bookingCells';
import CalendarDateInput from '../../components/CalendarDateInput';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Rate,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CommentOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

const RATING_LABELS = [
  '1 sao — Rất chưa hài lòng',
  '2 sao — Chưa hài lòng',
  '3 sao — Bình thường',
  '4 sao — Tốt',
  '5 sao — Xuất sắc',
];

function parseWallClockLocalDate(isoStr) {
  if (!isoStr) return null;
  const clean = String(isoStr).replace('Z', '').slice(0, 19);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss = '00'] = m;
  return new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss));
}

function SessionWindow({ isoStr }) {
  const start = parseWallClockLocalDate(isoStr);
  if (!start) return isoStr || '—';
  const end = new Date(start.getTime() + PT_DURATION_MINUTES * 60 * 1000);
  const datePart = `${pad2(start.getDate())}/${pad2(start.getMonth() + 1)}/${start.getFullYear()}`;
  const startHm = `${pad2(start.getHours())}:${pad2(start.getMinutes())}`;
  const endHm = `${pad2(end.getHours())}:${pad2(end.getMinutes())}`;
  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', columnGap: '0.4em' }}>
      <span style={{ whiteSpace: 'nowrap' }}>{datePart}</span>
      <span style={{ whiteSpace: 'nowrap' }}>
        {startHm}–{endHm}
      </span>
    </span>
  );
}

function formatWallClockDisplay(isoStr) {
  const dt = parseWallClockLocalDate(isoStr);
  if (!dt) return isoStr || '—';
  return `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()} ${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
}

function isEligibleToComplete(isoStr) {
  const start = parseWallClockLocalDate(isoStr);
  if (!start) return false;
  return Date.now() >= start.getTime() + PT_DURATION_MINUTES * 60 * 1000;
}

export default function PtSessionsPage() {
  const { user } = useAuth();
  const isTrainer = user?.chucVu === ROLE.TRAINER;
  const canComplete = [ROLE.TRAINER, ROLE.BRANCH_MANAGER].includes(user?.chucVu);
  const canReview = [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER].includes(user?.chucVu);

  const [activeTab, setActiveTab] = useState(() => (canComplete ? 'pending' : 'completed'));
  const [lastLatencyMs, setLastLatencyMs] = useState(null);

  const [pendingFilters, setPendingFilters] = useState({
    maHV: '',
    maHLV: '',
    tuNgay: '',
    denNgay: '',
  });
  const [pendingItems, setPendingItems] = useState([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingSize, setPendingSize] = useState(15);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [completingId, setCompletingId] = useState(null);
  const [completeFeedback, setCompleteFeedback] = useState(null);

  const [completedFilters, setCompletedFilters] = useState({
    maHV: '',
    maHLV: '',
    tuNgay: '',
    denNgay: '',
    chuaDanhGia: undefined,
  });
  const [completedItems, setCompletedItems] = useState([]);
  const [completedTotal, setCompletedTotal] = useState(0);
  const [completedPage, setCompletedPage] = useState(1);
  const [completedSize, setCompletedSize] = useState(15);
  const [completedLoading, setCompletedLoading] = useState(false);
  const [reviewFeedback, setReviewFeedback] = useState(null);

  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState(null);
  const [reviewForm] = Form.useForm();

  const pendingRequest = useRef(0);
  const fetchPending = useCallback(
    async (pageOverride, sizeOverride) => {
      const sequence = ++pendingRequest.current;
      setPendingLoading(true);
      try {
        const p = pageOverride ?? pendingPage;
        const s = sizeOverride ?? pendingSize;
        const params = {
          trangThai: 'Đã đặt',
          sort: 'asc',
          page: p,
          size: s,
        };
        if (user?.maCN && !isTrainer) params.maCN = user.maCN;
        if (pendingFilters.maHV.trim()) params.maHV = pendingFilters.maHV.trim();
        if (!isTrainer && pendingFilters.maHLV.trim()) params.maHLV = pendingFilters.maHLV.trim();
        if (pendingFilters.tuNgay) params.tuNgay = pendingFilters.tuNgay;
        if (pendingFilters.denNgay) params.denNgay = pendingFilters.denNgay;

        const res = await api.get('/pt/bookings', { params });
        if (sequence !== pendingRequest.current) return;
        setPendingItems(res.data?.items || []);
        setPendingTotal(res.data?.total || 0);
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      } catch (err) {
        if (sequence !== pendingRequest.current) return;
        message.error(err?.message || 'Không thể tải danh sách buổi PT chờ xác nhận');
      } finally {
        if (sequence === pendingRequest.current) setPendingLoading(false);
      }
    },
    [isTrainer, pendingFilters, pendingPage, pendingSize, user?.maCN],
  );

  const completedRequest = useRef(0);
  const fetchCompleted = useCallback(
    async (pageOverride, sizeOverride) => {
      const sequence = ++completedRequest.current;
      setCompletedLoading(true);
      try {
        const p = pageOverride ?? completedPage;
        const s = sizeOverride ?? completedSize;
        const params = {
          trangThai: 'Đã hoàn thành',
          sort: 'desc',
          page: p,
          size: s,
        };
        if (user?.maCN && !isTrainer) params.maCN = user.maCN;
        if (completedFilters.maHV.trim()) params.maHV = completedFilters.maHV.trim();
        if (!isTrainer && completedFilters.maHLV.trim()) params.maHLV = completedFilters.maHLV.trim();
        if (completedFilters.tuNgay) params.tuNgay = completedFilters.tuNgay;
        if (completedFilters.denNgay) params.denNgay = completedFilters.denNgay;
        if (completedFilters.chuaDanhGia !== undefined) params.chuaDanhGia = completedFilters.chuaDanhGia;

        const res = await api.get('/pt/bookings', { params });
        if (sequence !== completedRequest.current) return;
        setCompletedItems(res.data?.items || []);
        setCompletedTotal(res.data?.total || 0);
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      } catch (err) {
        if (sequence !== completedRequest.current) return;
        message.error(err?.message || 'Không thể tải danh sách buổi PT đã hoàn thành');
      } finally {
        if (sequence === completedRequest.current) setCompletedLoading(false);
      }
    },
    [completedFilters, completedPage, completedSize, isTrainer, user?.maCN],
  );

  useEffect(() => {
    fetchPending();
  }, [fetchPending]);

  useEffect(() => {
    fetchCompleted();
  }, [fetchCompleted]);

  const canCompleteRow = (record) => {
    if (!canComplete || record.trangThai !== 'Đã đặt') return false;
    if (isTrainer) return record.maHLV === user?.maNV;
    return true;
  };

  const handleCompleteSession = async (record) => {
    setCompletingId(record.maLH);
    setCompleteFeedback(null);
    try {
      const res = await api.patch(`/pt/bookings/${record.maLH}/complete`);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);

      const d = res.data || {};
      const beforeRemain = d.soBuoiPTConLaiTruoc ?? record.soBuoiPTConLai;
      const afterRemain = d.soBuoiPTConLai;
      const remainNote =
        afterRemain !== null && afterRemain !== undefined
          ? beforeRemain !== null && beforeRemain !== undefined
            ? ` · Số buổi PT còn lại: ${beforeRemain} → ${afterRemain} (giữ nguyên, không trừ lần hai)`
            : ` · Số buổi PT còn lại: ${afterRemain} (không trừ lần hai)`
          : '';

      const okText = `Đã xác nhận hoàn thành lịch #${record.maLH} → Trạng thái: ${d.trangThai || 'Đã hoàn thành'}${remainNote}.`;
      setCompleteFeedback({ type: 'success', text: okText });
      message.success(okText);

      await Promise.all([fetchPending(), fetchCompleted(1, completedSize)]);
      setCompletedPage(1);
    } catch (err) {
      const errMsg = err?.message || `Không thể xác nhận hoàn thành lịch #${record.maLH}`;
      setCompleteFeedback({
        type: 'error',
        text: `Từ chối xác nhận lịch #${record.maLH}: ${errMsg}`,
      });
      message.error(errMsg);
    } finally {
      setCompletingId(null);
    }
  };

  const openReviewModal = (record) => {
    setReviewError(null);
    setReviewTarget(record);
    reviewForm.resetFields();
    reviewForm.setFieldsValue({ diemDanhGia: 5, nhanXet: '' });
  };

  const handleSubmitReview = async (values) => {
    if (!reviewTarget) return;
    setReviewSubmitting(true);
    setReviewError(null);
    try {
      const payload = {
        diemDanhGia: Number(values.diemDanhGia),
        nhanXet: values.nhanXet ? String(values.nhanXet).trim() : '',
      };
      const res = await api.post(`/pt/bookings/${reviewTarget.maLH}/review`, payload);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);

      const okMsg = `Đã ghi nhận đánh giá ${payload.diemDanhGia}/5 sao cho buổi PT #${reviewTarget.maLH} (${reviewTarget.tenHLV}).`;
      setReviewFeedback({ type: 'success', text: okMsg });
      message.success(okMsg);
      setReviewTarget(null);
      await fetchCompleted();
    } catch (err) {
      setReviewError(err?.message || 'Không thể gửi đánh giá buổi tập');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const readyToCompleteCount = useMemo(
    () => pendingItems.filter((r) => isEligibleToComplete(r.ngayGioTap)).length,
    [pendingItems],
  );

  const pageRatingSummary = useMemo(() => {
    const rated = completedItems.filter((r) => r.diemDanhGia !== null && r.diemDanhGia !== undefined);
    const avg =
      rated.length > 0
        ? (rated.reduce((sum, r) => sum + Number(r.diemDanhGia), 0) / rated.length).toFixed(2)
        : '—';
    return { ratedCount: rated.length, unratedCount: completedItems.length - rated.length, avg };
  }, [completedItems]);

  const pendingColumns = [
    {
      title: 'Mã lịch',
      dataIndex: 'maLH',
      key: 'maLH',
      width: 74,
      render: (v) => <Text strong>#{v}</Text>,
    },
    {
      title: 'Khung giờ buổi tập',
      dataIndex: 'ngayGioTap',
      key: 'ngayGioTap',
      width: 155,
      render: (v) => (
        <Space size={4}>
          <ClockCircleOutlined style={{ color: '#1677ff' }} />
          <SessionWindow isoStr={v} />
        </Space>
      ),
    },
    {
      title: 'Hội viên',
      key: 'hoiVien',
      width: 155,
      render: renderMember,
    },
    {
      title: 'HLV / Chi nhánh',
      key: 'hlv',
      width: 146,
      render: renderTrainer,
    },
    {
      title: 'Gói PT & Buổi còn lại',
      key: 'goi',
      width: 145,
      render: (_, r) => (
        <div>
          <Text code>{r.maHD}</Text> #{r.stt}
          {r.soBuoiPTConLai !== null && r.soBuoiPTConLai !== undefined && (
            <div style={{ fontSize: 13, color: '#555' }}>
              Còn lại: <b>{r.soBuoiPTConLai}</b> buổi
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Điều kiện 60 phút',
      key: 'eligible',
      width: 134,
      render: (_, r) =>
        isEligibleToComplete(r.ngayGioTap) ? (
          <Tag icon={<CheckCircleOutlined />} color="green">
            Đủ 60 phút
          </Tag>
        ) : (
          <Tag icon={<ClockCircleOutlined />} color="orange">
            Chưa đủ 60 phút
          </Tag>
        ),
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 125,
      fixed: 'right',
      render: (_, r) => {
        if (!canCompleteRow(r)) {
          return (
            <Tooltip title="Chỉ HLV phụ trách hoặc Quản lý chi nhánh được xác nhận hoàn thành">
              <Text type="secondary">Không có quyền</Text>
            </Tooltip>
          );
        }
        const eligible = isEligibleToComplete(r.ngayGioTap);
        return (
          <Popconfirm
            title={`Xác nhận hoàn thành buổi PT #${r.maLH}?`}
            description={
              eligible
                ? 'Trạng thái sẽ chuyển sang Đã hoàn thành; số buổi PT còn lại giữ nguyên (không trừ lần hai).'
                : 'Buổi tập chưa đủ 60 phút để xác nhận hoàn thành.'
            }
            okText="Xác nhận"
            cancelText="Đóng"
            onConfirm={() => handleCompleteSession(r)}
          >
            <Button
              size="small"
              type={eligible ? 'primary' : 'default'}
              icon={<CheckCircleOutlined />}
              loading={completingId === r.maLH}
            >
              Hoàn thành
            </Button>
          </Popconfirm>
        );
      },
    },
  ];

  const completedColumns = [
    {
      title: 'Mã lịch',
      dataIndex: 'maLH',
      key: 'maLH',
      width: 74,
      render: (v) => <Text strong>#{v}</Text>,
    },
    {
      title: 'Khung giờ buổi tập',
      dataIndex: 'ngayGioTap',
      key: 'ngayGioTap',
      width: 153,
      render: (v) => <SessionWindow isoStr={v} />,
    },
    {
      title: 'Hội viên',
      key: 'hoiVien',
      width: 146,
      render: (_, r) => (
        <div>
          <Text strong>{r.tenHoiVien}</Text>
          <div style={{ fontSize: 13, color: '#666' }}>{r.maHV}</div>
        </div>
      ),
    },
    {
      title: 'HLV / Chi nhánh',
      key: 'hlv',
      width: 150,
      render: renderTrainer,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      width: 112,
      render: renderBookingStatus,
    },
    {
      title: 'Đánh giá HLV (1–5 sao)',
      key: 'rating',
      width: 210,
      render: (_, r) => {
        if (r.diemDanhGia === null || r.diemDanhGia === undefined) {
          return <Tag color="default">Chưa đánh giá</Tag>;
        }
        return (
          <div>
            <Space size={6}>
              <Rate disabled value={r.diemDanhGia} style={{ fontSize: 14 }} />
              <Text strong>{r.diemDanhGia}/5</Text>
            </Space>
            {r.nhanXet && (
              <div style={{ fontSize: 13, color: '#444', marginTop: 2 }}>
                <CommentOutlined style={{ marginRight: 4, color: '#888' }} />
                {r.nhanXet}
              </div>
            )}
            {r.ngayDanhGia && (
              <div style={{ fontSize: 12, color: '#888' }}>
                Gửi lúc {formatWallClockDisplay(r.ngayDanhGia)}
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 125,
      fixed: 'right',
      render: (_, r) => {
        const isRated = r.diemDanhGia !== null && r.diemDanhGia !== undefined;
        if (isRated) {
          return (
            <Tooltip title="Mỗi buổi PT chỉ được đánh giá tối đa một lần">
              <Button size="small" disabled icon={<StarFilled />}>
                Đã đánh giá
              </Button>
            </Tooltip>
          );
        }
        if (!canReview) {
          return (
            <Tooltip title="Chỉ Lễ tân hoặc Quản lý chi nhánh nhập đánh giá theo yêu cầu hội viên">
              <Text type="secondary">Chờ đánh giá</Text>
            </Tooltip>
          );
        }
        return (
          <Button size="small" type="primary" icon={<StarOutlined />} onClick={() => openReviewModal(r)}>
            Đánh giá
          </Button>
        );
      },
    },
  ];

  return (
    <div>
      <Row justify="space-between" align="middle" gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col>
          <Title className="page-title" level={1} style={{ margin: '0 0 4px' }}>
            Buổi tập & Đánh giá
          </Title>
          <Text type="secondary">
            Xác nhận sau 60 phút tập. Mỗi buổi đã hoàn thành được đánh giá một lần.
          </Text>
        </Col>
        <Col>
          <Space wrap>
            {lastLatencyMs !== null && (
              <Tag icon={<ThunderboltOutlined />} color="default">
                Phản hồi {lastLatencyMs} ms
              </Tag>
            )}
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                fetchPending();
                fetchCompleted();
              }}
            >
              Làm mới
            </Button>
          </Space>
        </Col>
      </Row>

      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Buổi chờ xác nhận"
              value={pendingTotal}
              valueStyle={{ fontSize: 20, color: '#1677ff' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Đủ 60 phút trên trang"
              value={readyToCompleteCount}
              valueStyle={{ fontSize: 20, color: '#389e0d' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Buổi đã hoàn thành" value={completedTotal} valueStyle={{ fontSize: 20 }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Điểm TB (trang hiện tại)"
              value={pageRatingSummary.avg}
              suffix={pageRatingSummary.ratedCount > 0 ? `/ 5 (${pageRatingSummary.ratedCount} lượt)` : ''}
              valueStyle={{ fontSize: 20, color: '#faad14' }}
            />
          </Card>
        </Col>
      </Row>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'pending',
            label: `Chờ xác nhận (${pendingTotal})`,
            children: (
              <div>
                <Card size="small" style={{ marginBottom: 12 }}>
                  <Row gutter={[8, 8]} align="bottom">
                    <Col xs={24} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Mã hội viên
                      </Text>
                      <Input
                        placeholder="Nhập mã hội viên"
                        value={pendingFilters.maHV}
                        onChange={(e) => setPendingFilters((f) => ({ ...f, maHV: e.target.value }))}
                      />
                    </Col>
                    {!isTrainer && (
                      <Col xs={24} sm={6} md={4}>
                        <Text type="secondary" style={{ fontSize: 13 }}>
                          Mã HLV
                        </Text>
                        <Input
                          placeholder="Nhập mã HLV"
                          value={pendingFilters.maHLV}
                          onChange={(e) => setPendingFilters((f) => ({ ...f, maHLV: e.target.value }))}
                        />
                      </Col>
                    )}
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Từ ngày
                      </Text>
                      <CalendarDateInput
                        value={pendingFilters.tuNgay}
                        onChange={(value) => setPendingFilters((f) => ({ ...f, tuNgay: value }))}
                      />
                    </Col>
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Đến ngày
                      </Text>
                      <CalendarDateInput
                        value={pendingFilters.denNgay}
                        onChange={(value) => setPendingFilters((f) => ({ ...f, denNgay: value }))}
                      />
                    </Col>
                    <Col xs={24} md={8}>
                      <Space>
                        <Button
                          type="primary"
                          icon={<SearchOutlined />}
                          onClick={() => {
                            setPendingPage(1);
                            fetchPending(1, pendingSize);
                          }}
                        >
                          Lọc
                        </Button>
                        <Button
                          onClick={() => {
                            setPendingFilters({ maHV: '', maHLV: '', tuNgay: '', denNgay: '' });
                            setPendingPage(1);
                          }}
                        >
                          Xóa lọc
                        </Button>
                      </Space>
                    </Col>
                  </Row>
                </Card>

                {completeFeedback && (
                  <Alert
                    type={completeFeedback.type}
                    showIcon
                    closable
                    message={completeFeedback.text}
                    onClose={() => setCompleteFeedback(null)}
                    style={{ marginBottom: 12 }}
                  />
                )}

                <Table
                  rowKey="maLH"
                  size="small"
                  loading={pendingLoading}
                  columns={pendingColumns}
                  dataSource={pendingItems}
                  scroll={{ x: 1060 }}
                  locale={{ emptyText: <Empty description="Không có buổi tập PT nào đang chờ xác nhận" /> }}
                  pagination={{
                    current: pendingPage,
                    pageSize: pendingSize,
                    total: pendingTotal,
                    showSizeChanger: true,
                    locale: { items_per_page: '/ trang' },
                    showTotal: (t) => `Tổng ${t} buổi chờ xác nhận`,
                    onChange: (p, s) => {
                      setPendingPage(p);
                      setPendingSize(s);
                    },
                  }}
                />
              </div>
            ),
          },
          {
            key: 'completed',
            label: `Đã hoàn thành (${completedTotal})`,
            children: (
              <div>
                <Card size="small" style={{ marginBottom: 12 }}>
                  <Row gutter={[8, 8]} align="bottom">
                    <Col xs={24} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Mã hội viên
                      </Text>
                      <Input
                        placeholder="Nhập mã hội viên"
                        value={completedFilters.maHV}
                        onChange={(e) => setCompletedFilters((f) => ({ ...f, maHV: e.target.value }))}
                      />
                    </Col>
                    {!isTrainer && (
                      <Col xs={24} sm={6} md={4}>
                        <Text type="secondary" style={{ fontSize: 13 }}>
                          Mã HLV
                        </Text>
                        <Input
                          placeholder="Nhập mã HLV"
                          value={completedFilters.maHLV}
                          onChange={(e) => setCompletedFilters((f) => ({ ...f, maHLV: e.target.value }))}
                        />
                      </Col>
                    )}
                    <Col xs={24} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Tình trạng đánh giá
                      </Text>
                      <Select
                        allowClear
                        placeholder="Tất cả"
                        style={{ width: '100%' }}
                        value={completedFilters.chuaDanhGia}
                        onChange={(val) => setCompletedFilters((f) => ({ ...f, chuaDanhGia: val }))}
                        options={[
                          { value: 'true', label: 'Chưa đánh giá' },
                          { value: 'false', label: 'Đã đánh giá' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Từ ngày
                      </Text>
                      <CalendarDateInput
                        value={completedFilters.tuNgay}
                        onChange={(value) => setCompletedFilters((f) => ({ ...f, tuNgay: value }))}
                      />
                    </Col>
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 13 }}>
                        Đến ngày
                      </Text>
                      <CalendarDateInput
                        value={completedFilters.denNgay}
                        onChange={(value) => setCompletedFilters((f) => ({ ...f, denNgay: value }))}
                      />
                    </Col>
                    <Col xs={24} md={4}>
                      <Space>
                        <Button
                          type="primary"
                          icon={<SearchOutlined />}
                          onClick={() => {
                            setCompletedPage(1);
                            fetchCompleted(1, completedSize);
                          }}
                        >
                          Lọc
                        </Button>
                        <Button
                          onClick={() => {
                            setCompletedFilters({
                              maHV: '',
                              maHLV: '',
                              tuNgay: '',
                              denNgay: '',
                              chuaDanhGia: undefined,
                            });
                            setCompletedPage(1);
                          }}
                        >
                          Xóa lọc
                        </Button>
                      </Space>
                    </Col>
                  </Row>
                </Card>

                {reviewFeedback && (
                  <Alert
                    type={reviewFeedback.type}
                    showIcon
                    closable
                    message={reviewFeedback.text}
                    onClose={() => setReviewFeedback(null)}
                    style={{ marginBottom: 12 }}
                  />
                )}

                <Table
                  rowKey="maLH"
                  size="small"
                  loading={completedLoading}
                  columns={completedColumns}
                  dataSource={completedItems}
                  scroll={{ x: 1060 }}
                  locale={{
                    emptyText: <Empty description="Chưa có buổi tập PT nào đã hoàn thành theo bộ lọc" />,
                  }}
                  pagination={{
                    current: completedPage,
                    pageSize: completedSize,
                    total: completedTotal,
                    showSizeChanger: true,
                    locale: { items_per_page: '/ trang' },
                    showTotal: (t) => `Tổng ${t} buổi đã hoàn thành`,
                    onChange: (p, s) => {
                      setCompletedPage(p);
                      setCompletedSize(s);
                    },
                  }}
                />
              </div>
            ),
          },
        ]}
      />

      <Modal
        title={reviewTarget ? `Đánh giá buổi tập PT #${reviewTarget.maLH}` : 'Đánh giá buổi tập PT'}
        open={Boolean(reviewTarget)}
        onCancel={() => setReviewTarget(null)}
        onOk={() => reviewForm.submit()}
        okText="Gửi đánh giá"
        cancelText="Đóng"
        confirmLoading={reviewSubmitting}
        width={560}
      >
        {reviewTarget && (
          <Descriptions bordered size="small" column={1} style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Hội viên">
              {reviewTarget.tenHoiVien} ({reviewTarget.maHV})
            </Descriptions.Item>
            <Descriptions.Item label="Huấn luyện viên">
              {reviewTarget.tenHLV} ({reviewTarget.maHLV}) · {reviewTarget.maCN}
            </Descriptions.Item>
            <Descriptions.Item label="Thời gian tập">
              <SessionWindow isoStr={reviewTarget.ngayGioTap} />
            </Descriptions.Item>
          </Descriptions>
        )}

        {reviewError && (
          <Alert
            type="error"
            showIcon
            message="Không thể lưu đánh giá"
            description={reviewError}
            style={{ marginBottom: 12 }}
          />
        )}

        <Form form={reviewForm} layout="vertical" onFinish={handleSubmitReview}>
          <Form.Item
            label="Điểm đánh giá (1–5 sao)"
            name="diemDanhGia"
            rules={[
              { required: true, message: 'Vui lòng chọn số sao từ 1 đến 5' },
              {
                validator: (_, val) =>
                  Number.isInteger(Number(val)) && Number(val) >= 1 && Number(val) <= 5
                    ? Promise.resolve()
                    : Promise.reject(new Error('Điểm đánh giá phải từ 1 đến 5 sao')),
              },
            ]}
          >
            <Rate tooltips={RATING_LABELS} />
          </Form.Item>

          <Form.Item
            label="Nhận xét (tùy chọn, tối đa 500 ký tự)"
            name="nhanXet"
            rules={[{ max: 500, message: 'Nhận xét không được vượt quá 500 ký tự' }]}
          >
            <Input.TextArea
              rows={3}
              maxLength={500}
              showCount
              placeholder="Ghi nhận phản hồi của hội viên về buổi tập và HLV..."
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
