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
  InputNumber,
  Modal,
  Popconfirm,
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
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

const PT_DURATION_MINUTES = 60;

const STATUS_COLOR = {
  'Đã đặt': 'processing',
  'Đã hoàn thành': 'success',
  'Hủy': 'default',
};

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDateOffsetStr(daysOffset = 0) {
  const d = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatWallClockDisplay(isoStr) {
  if (!isoStr) return '—';
  const clean = String(isoStr).replace('Z', '').replace('T', ' ').slice(0, 19);
  const [datePart, timePart] = clean.split(' ');
  if (!datePart) return clean;
  const [y, m, d] = datePart.split('-');
  return timePart ? `${d}/${m}/${y} ${timePart.slice(0, 8)}` : `${d}/${m}/${y}`;
}

function parseMinutesOfDay(timeOrIso) {
  if (!timeOrIso) return null;
  const str = String(timeOrIso).trim();
  const isoMatch = str.match(/[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (isoMatch) {
    return Number(isoMatch[1]) * 60 + Number(isoMatch[2]) + Number(isoMatch[3] || 0) / 60;
  }
  const hmMatch = str.match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (hmMatch) {
    return Number(hmMatch[1]) * 60 + Number(hmMatch[2]) + Number(hmMatch[3] || 0) / 60;
  }
  return null;
}

function formatMinutesRange(startMin) {
  const s = Math.floor(startMin);
  const e = s + PT_DURATION_MINUTES;
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}–${pad2(Math.floor(e / 60))}:${pad2(e % 60)}`;
}

// Kiểm tra giao nhau khoảng 60 phút giữa 1 buổi tập [bookStart, bookStart+60) và khung giờ [slotStart, slotStart+60)
// Khớp tuyệt đối logic chống trùng của SP_LICHHEN_DatLich: hai buổi chỉ giao nhau khi |bookStart - slotStart| < 60 phút.
function findOverlappingBookings(trainerBookings, slotStr) {
  const slotStart = parseMinutesOfDay(slotStr);
  if (slotStart === null || !Array.isArray(trainerBookings)) return [];
  const slotEnd = slotStart + PT_DURATION_MINUTES;
  return trainerBookings.filter((b) => {
    const bookStart = parseMinutesOfDay(b.ngayGioTap);
    if (bookStart === null) return false;
    const bookEnd = bookStart + PT_DURATION_MINUTES;
    return bookStart < slotEnd && slotStart < bookEnd;
  });
}

function getHoursUntilSession(isoStr) {
  if (!isoStr) return -999;
  const clean = String(isoStr).replace('Z', '').slice(0, 19);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return -999;
  const [, y, mo, d, hh, mm, ss = '00'] = m;
  const sessionLocal = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  return (sessionLocal.getTime() - Date.now()) / (60 * 60 * 1000);
}

export default function PtBookingsPage() {
  const { user } = useAuth();
  const isTrainer = user?.chucVu === ROLE.TRAINER;
  const canBook = [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER].includes(user?.chucVu);

  const [activeTab, setActiveTab] = useState('schedule');
  const [lastLatencyMs, setLastLatencyMs] = useState(null);

  // ---------- F16: Lưới lịch HLV ----------
  const [scheduleDate, setScheduleDate] = useState(() => getDateOffsetStr(2));
  const [selectedTrainer, setSelectedTrainer] = useState(undefined);
  const [scheduleData, setScheduleData] = useState(null);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState(null);

  // ---------- F18: Danh sách lịch hẹn ----------
  const [bookingFilters, setBookingFilters] = useState({
    maHV: '',
    maHLV: '',
    trangThai: undefined,
    tuNgay: '',
    denNgay: '',
  });
  const [bookings, setBookings] = useState([]);
  const [bookingsTotal, setBookingsTotal] = useState(0);
  const [bookingsPage, setBookingsPage] = useState(1);
  const [bookingsSize, setBookingsSize] = useState(15);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  // ---------- F17: Modal Đặt lịch PT ----------
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookSubmitting, setBookSubmitting] = useState(false);
  const [bookingReceipt, setBookingReceipt] = useState(null);
  const [bookError, setBookError] = useState(null);
  const [pkgLoading, setPkgLoading] = useState(false);
  const [memberInfo, setMemberInfo] = useState(null);
  const [memberPackages, setMemberPackages] = useState([]);
  const [bookForm] = Form.useForm();

  // ---------- Chi tiết nhanh 1 lịch khi click trên lưới ----------
  const [inspectBooking, setInspectBooking] = useState(null);

  const effectiveMaCN = user?.maCN || '';

  const scheduleRequest = useRef(0);
  const fetchSchedule = useCallback(async () => {
    const sequence = ++scheduleRequest.current;
    setScheduleLoading(true);
    setScheduleError(null);
    try {
      const params = { ngay: scheduleDate };
      if (effectiveMaCN) params.maCN = effectiveMaCN;
      if (selectedTrainer) params.maHLV = selectedTrainer;
      const res = await api.get('/pt/schedule', { params });
      if (sequence !== scheduleRequest.current) return;
      setScheduleData(res.data);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      if (sequence !== scheduleRequest.current) return;
      setScheduleError(err?.message || 'Không thể tải lịch HLV');
    } finally {
      if (sequence === scheduleRequest.current) setScheduleLoading(false);
    }
  }, [effectiveMaCN, scheduleDate, selectedTrainer]);

  const bookingsRequest = useRef(0);
  const fetchBookings = useCallback(async (pageOverride, sizeOverride) => {
    const sequence = ++bookingsRequest.current;
    setBookingsLoading(true);
    try {
      const p = pageOverride ?? bookingsPage;
      const s = sizeOverride ?? bookingsSize;
      const params = { page: p, size: s };
      if (effectiveMaCN && !isTrainer) params.maCN = effectiveMaCN;
      if (bookingFilters.maHV.trim()) params.maHV = bookingFilters.maHV.trim();
      if (bookingFilters.maHLV.trim()) params.maHLV = bookingFilters.maHLV.trim();
      if (bookingFilters.trangThai) params.trangThai = bookingFilters.trangThai;
      if (bookingFilters.tuNgay) params.tuNgay = bookingFilters.tuNgay;
      if (bookingFilters.denNgay) params.denNgay = bookingFilters.denNgay;

      const res = await api.get('/pt/bookings', { params });
      if (sequence !== bookingsRequest.current) return;
      setBookings(res.data?.items || []);
      setBookingsTotal(res.data?.total || 0);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      if (sequence !== bookingsRequest.current) return;
      message.error(err?.message || 'Không thể tải danh sách lịch hẹn PT');
    } finally {
      if (sequence === bookingsRequest.current) setBookingsLoading(false);
    }
  }, [bookingFilters, bookingsPage, bookingsSize, effectiveMaCN, isTrainer]);

  useEffect(() => {
    fetchSchedule();
  }, [fetchSchedule]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  // Gom các buổi tập chưa hủy theo từng HLV để xét giao nhau khoảng 60 phút với từng ô khung giờ
  const bookingsByTrainer = useMemo(() => {
    const map = {};
    (scheduleData?.lichDaDat || []).forEach((b) => {
      if (!map[b.maHLV]) map[b.maHLV] = [];
      map[b.maHLV].push(b);
    });
    return map;
  }, [scheduleData]);

  const openBookModal = (prefill = {}) => {
    setBookError(null);
    setMemberInfo(null);
    setMemberPackages([]);
    bookForm.resetFields();
    bookForm.setFieldsValue({
      maCN: prefill.maCN || effectiveMaCN,
      maHLV: prefill.maHLV || undefined,
      ngay: prefill.ngay || scheduleDate,
      gio: prefill.gio ? `${prefill.gio}:00` : '09:00:00',
      stt: 1,
    });
    setBookingReceipt(null);
    setBookModalOpen(true);
  };

  const handleLookupPackages = async () => {
    const rawMaHV = bookForm.getFieldValue('maHV');
    const maHV = rawMaHV ? String(rawMaHV).trim() : '';
    if (!maHV) {
      message.warning('Vui lòng nhập Mã hội viên (ví dụ: HV_TESTPT) trước khi tra gói PT');
      return;
    }
    setPkgLoading(true);
    setBookError(null);
    try {
      const res = await api.get(`/pt/member-packages/${encodeURIComponent(maHV)}`);
      setMemberInfo(res.data?.hoiVien || null);
      const pkgs = res.data?.goiPT || [];
      setMemberPackages(pkgs);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);

      const firstUsable = pkgs.find((p) => (p.soBuoiPTConLai ?? 0) > 0) || pkgs[0];
      if (firstUsable) {
        bookForm.setFieldsValue({ maHD: firstUsable.maHD, stt: firstUsable.stt });
        message.success(`Tìm thấy ${pkgs.length} gói PT đang hiệu lực của ${res.data?.hoiVien?.hoTen || maHV}`);
      } else {
        message.warning('Hội viên chưa có gói PT 1-1 nào đang hiệu lực');
      }
    } catch (err) {
      setMemberInfo(null);
      setMemberPackages([]);
      setBookError(err?.message || 'Không tìm thấy thông tin gói PT của hội viên');
    } finally {
      setPkgLoading(false);
    }
  };

  const handleSubmitBooking = async (values) => {
    setBookSubmitting(true);
    setBookError(null);
    try {
      const timeRaw = String(values.gio || '09:00:00').trim();
      const normalizedTime = /^\d{2}:\d{2}$/.test(timeRaw) ? `${timeRaw}:00` : timeRaw;
      const ngayGioTap = `${values.ngay}T${normalizedTime}`;

      const payload = {
        maHV: String(values.maHV).trim(),
        maHD: String(values.maHD).trim(),
        stt: Number(values.stt),
        maCN: String(values.maCN || effectiveMaCN).trim(),
        maHLV: String(values.maHLV).trim(),
        ngayGioTap,
      };

      const res = await api.post('/pt/bookings', payload);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);

      const created = res.data || {};
      const remainText = created.soBuoiPTConLai !== null && created.soBuoiPTConLai !== undefined
        ? ` · Số buổi còn lại: ${created.soBuoiPTConLai}`
        : '';
      setBookingReceipt(`Đã đặt lịch #${created.maLH} · ${payload.maHV} · HLV ${payload.maHLV} · ${formatWallClockDisplay(ngayGioTap)}${remainText}`);

      setBookModalOpen(false);
      await Promise.all([fetchSchedule(), fetchBookings(1, bookingsSize)]);
      setBookingsPage(1);
    } catch (err) {
      setBookError(err?.message || 'Không thể đặt lịch PT');
    } finally {
      setBookSubmitting(false);
    }
  };

  const handleCancelBooking = async (maLH) => {
    setCancellingId(maLH);
    setCancelFeedback(null);
    try {
      const res = await api.patch(`/pt/bookings/${maLH}/cancel`);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);

      const data = res.data || {};
      const feedbackMsg = res.message || (data.hoanBuoi
        ? `Đã hủy lịch #${maLH} và hoàn 1 buổi tập.`
        : `Đã hủy lịch #${maLH}.`);
      setCancelFeedback({ type: 'success', text: feedbackMsg });
      message.success(feedbackMsg);
      setInspectBooking(null);
      await Promise.all([fetchSchedule(), fetchBookings()]);
    } catch (err) {
      const errMsg = err?.message || `Không thể hủy lịch #${maLH}`;
      setCancelFeedback({
        type: 'error',
        text: `Từ chối hủy lịch #${maLH}: ${errMsg}`,
      });
      message.error(errMsg);
    } finally {
      setCancellingId(null);
    }
  };

  const canCancelRow = (record) => {
    if (record.trangThai !== 'Đã đặt') return false;
    if (isTrainer) return record.maHLV === user?.maNV;
    return [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER].includes(user?.chucVu);
  };

  // Cột lưới lịch HLV theo khung giờ 60 phút (chặn cả các lịch giao nhau lệch phút như 09:30–10:30)
  const scheduleColumns = useMemo(() => {
    const slots = scheduleData?.khungGio || [];
    const baseCols = [
      {
        title: 'Huấn luyện viên',
        dataIndex: 'hoTen',
        key: 'hoTen',
        fixed: 'left',
        width: 210,
        render: (_, row) => (
          <div>
            <Text strong>{row.hoTen}</Text>
            <div style={{ fontSize: 12, color: '#666' }}>
              {row.maHLV} {row.chuyenMon ? `· ${row.chuyenMon}` : ''}
            </div>
          </div>
        ),
      },
    ];

    const slotCols = slots.map((slot) => ({
      title: slot,
      key: slot,
      width: 126,
      align: 'center',
      render: (_, trainer) => {
        const overlaps = findOverlappingBookings(bookingsByTrainer[trainer.maHLV], slot);
        if (overlaps.length > 0) {
          const primary = overlaps[0];
          const slotStartMin = parseMinutesOfDay(slot);
          const bookStartMin = parseMinutesOfDay(primary.ngayGioTap);
          const isExactStart = overlaps.length === 1 && bookStartMin === slotStartMin;
          const isCompleted = overlaps.every((b) => b.trangThai === 'Đã hoàn thành');
          const tooltipText = overlaps
            .map((b) => {
              const bm = parseMinutesOfDay(b.ngayGioTap);
              const rangeLabel = bm !== null ? formatMinutesRange(bm) : formatWallClockDisplay(b.ngayGioTap);
              return `Lịch #${b.maLH} · ${rangeLabel} · ${b.tenHoiVien} (${b.maHV}) · ${b.trangThai}`;
            })
            .join(' | ');
          const label = isExactStart
            ? primary.maHV
            : (overlaps.length > 1
              ? `Bận (${overlaps.length} lịch)`
              : `Bận ${formatMinutesRange(bookStartMin)}`);

          return (
            <Tooltip title={tooltipText}>
              <Tag
                color={isCompleted ? 'success' : (isExactStart ? 'blue' : 'orange')}
                style={{ cursor: 'pointer', marginInlineEnd: 0, width: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}
                onClick={() => setInspectBooking({ ...primary, tenHLV: trainer.hoTen, maCN: scheduleData?.maCN })}
              >
                {label}
              </Tag>
            </Tooltip>
          );
        }

        if (!canBook) {
          return <Text type="secondary" style={{ fontSize: 12 }}>Trống</Text>;
        }

        return (
          <Button
            size="small"
            type="dashed"
            style={{ color: '#389e0d', borderColor: '#b7eb8f', fontSize: 12 }}
            onClick={() => openBookModal({
              maCN: scheduleData?.maCN || effectiveMaCN,
              maHLV: trainer.maHLV,
              ngay: scheduleDate,
              gio: slot,
            })}
          >
            Trống
          </Button>
        );
      },
    }));

    return [...baseCols, ...slotCols];
  }, [bookingsByTrainer, canBook, effectiveMaCN, scheduleData, scheduleDate]);

  // Cột bảng danh sách lịch hẹn PT (F18)
  const bookingColumns = [
    {
      title: 'Mã lịch',
      dataIndex: 'maLH',
      key: 'maLH',
      width: 74,
      render: (v) => <Text strong>#{v}</Text>,
    },
    {
      title: 'Thời gian tập',
      dataIndex: 'ngayGioTap',
      key: 'ngayGioTap',
      width: 144,
      render: (v) => (
        <Space size={4}>
          <ClockCircleOutlined style={{ color: '#1677ff' }} />
          <span>{formatWallClockDisplay(v)}</span>
        </Space>
      ),
    },
    {
      title: 'Hội viên',
      key: 'hoiVien',
      width: 153,
      render: (_, r) => (
        <div>
          <Text strong>{r.tenHoiVien}</Text>
          <div style={{ fontSize: 12, color: '#666' }}>{r.maHV} · {r.sdtHoiVien}</div>
        </div>
      ),
    },
    {
      title: 'HLV / Chi nhánh',
      key: 'hlv',
      width: 146,
      render: (_, r) => (
        <div>
          <div>{r.tenHLV} ({r.maHLV})</div>
          <Tag color="geekblue" style={{ marginTop: 2 }}>{r.maCN}</Tag>
        </div>
      ),
    },
    {
      title: 'Gói PT',
      key: 'goi',
      width: 144,
      render: (_, r) => (
        <div>
          <Text code>{r.maHD}</Text> #{r.stt}
          {r.soBuoiPTConLai !== null && r.soBuoiPTConLai !== undefined && (
            <div style={{ fontSize: 12, color: '#555' }}>Còn lại: <b>{r.soBuoiPTConLai}</b> buổi</div>
          )}
        </div>
      ),
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      width: 112,
      render: (status) => <Tag color={STATUS_COLOR[status] || 'default'}>{status}</Tag>,
    },
    {
      title: 'Hạn hủy',
      key: 'cancelPolicy',
      width: 112,
      render: (_, r) => {
        if (r.trangThai !== 'Đã đặt') return <Text type="secondary">—</Text>;
        const hrs = getHoursUntilSession(r.ngayGioTap);
        return hrs >= 24
          ? <Tag icon={<CheckCircleOutlined />} color="green">Từ 24 giờ</Tag>
          : <Tag icon={<CloseCircleOutlined />} color="red">Dưới 24 giờ</Tag>;
      },
    },
    {
      title: 'Thao tác',
      key: 'action',
      width: 96,
      fixed: 'right',
      render: (_, r) => {
        if (!canCancelRow(r)) return <Text type="secondary">—</Text>;
        const hrs = getHoursUntilSession(r.ngayGioTap);
        return (
          <Popconfirm
            title={`Hủy lịch hẹn #${r.maLH}?`}
            description={
              hrs >= 24
                ? 'Hội viên được hoàn một buổi PT khi xác nhận hủy.'
                : 'Còn dưới 24 giờ đến buổi tập. Lịch đã quá hạn hủy.'
            }
            okText="Xác nhận hủy"
            cancelText="Đóng"
            okButtonProps={{ danger: true }}
            onConfirm={() => handleCancelBooking(r.maLH)}
          >
            <Button
              size="small"
              danger
              loading={cancellingId === r.maLH}
            >
              Hủy lịch
            </Button>
          </Popconfirm>
        );
      },
    },
  ];

  const trainerOptions = useMemo(
    () => (scheduleData?.huanLuyenVien || []).map((t) => ({
      value: t.maHLV,
      label: `${t.hoTen} (${t.maHLV})`,
    })),
    [scheduleData]
  );

  return (
    <div>
      {/* Header */}
      <Row justify="space-between" align="middle" gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col>
          <Title level={3} style={{ margin: '0 0 4px' }}>Đặt lịch PT</Title>
          <Text type="secondary">Đặt hoặc hủy lịch trước giờ tập ít nhất 24 giờ. Hủy hợp lệ được hoàn một buổi.</Text>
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
              onClick={() => { fetchSchedule(); fetchBookings(); }}
            >
              Làm mới
            </Button>
            {canBook && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => openBookModal()}>
                Đặt lịch PT mới
              </Button>
            )}
          </Space>
        </Col>
      </Row>

      {bookingReceipt && <Alert type="success" showIcon closable message={bookingReceipt}
        onClose={() => setBookingReceipt(null)} style={{ marginBottom: 12 }} />}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'schedule',
            label: 'Lịch theo HLV',
            children: (
              <div>
                <Card size="small" style={{ marginBottom: 16 }}>
                  <Row gutter={[12, 12]} align="middle">
                    <Col xs={24} sm={8} md={5}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Ngày xem lịch</Text>
                      <Input
                        type="date"
                        value={scheduleDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                      />
                    </Col>
                    <Col xs={24} sm={16} md={9}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Lọc theo HLV</Text>
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="Tất cả HLV tại chi nhánh"
                        style={{ width: '100%' }}
                        value={selectedTrainer}
                        options={trainerOptions}
                        onChange={setSelectedTrainer}
                      />
                    </Col>
                    <Col xs={24} md={10}>
                      <Row gutter={12}>
                        <Col span={8}>
                          <Statistic
                            title="Giờ mở cửa"
                            value={scheduleData ? `${scheduleData.gioMo}–${scheduleData.gioDong}` : '—'}
                            valueStyle={{ fontSize: 15 }}
                          />
                        </Col>
                        <Col span={8}>
                          <Statistic
                            title="Số HLV"
                            value={scheduleData?.huanLuyenVien?.length ?? 0}
                            valueStyle={{ fontSize: 15 }}
                          />
                        </Col>
                        <Col span={8}>
                          <Statistic
                            title="Lịch trong ngày"
                            value={scheduleData?.lichDaDat?.length ?? 0}
                            valueStyle={{ fontSize: 15, color: '#1677ff' }}
                          />
                        </Col>
                      </Row>
                    </Col>
                  </Row>
                </Card>

                {scheduleError && (
                  <Alert type="error" showIcon message={scheduleError} style={{ marginBottom: 12 }} />
                )}

                <Table
                  rowKey="maHLV"
                  size="small"
                  bordered
                  loading={scheduleLoading}
                  columns={scheduleColumns}
                  dataSource={scheduleData?.huanLuyenVien || []}
                  pagination={{ pageSize: 10, showSizeChanger: false }}
                  scroll={{ x: 'max-content' }}
                  locale={{ emptyText: <Empty description="Không có HLV công tác tại chi nhánh trong ngày này" /> }}
                />
              </div>
            ),
          },
          {
            key: 'bookings',
            label: `Danh sách lịch hẹn (${bookingsTotal})`,
            children: (
              <div>
                <Card size="small" style={{ marginBottom: 12 }}>
                  <Row gutter={[8, 8]} align="bottom">
                    <Col xs={24} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Mã hội viên</Text>
                      <Input
                        placeholder="Nhập mã hội viên"
                        value={bookingFilters.maHV}
                        onChange={(e) => setBookingFilters((f) => ({ ...f, maHV: e.target.value }))}
                      />
                    </Col>
                    {!isTrainer && (
                      <Col xs={24} sm={6} md={4}>
                        <Text type="secondary" style={{ fontSize: 12 }}>Mã HLV</Text>
                        <Input
                          placeholder="Nhập mã HLV"
                          value={bookingFilters.maHLV}
                          onChange={(e) => setBookingFilters((f) => ({ ...f, maHLV: e.target.value }))}
                        />
                      </Col>
                    )}
                    <Col xs={24} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Trạng thái</Text>
                      <Select
                        allowClear
                        placeholder="Tất cả"
                        style={{ width: '100%' }}
                        value={bookingFilters.trangThai}
                        onChange={(val) => setBookingFilters((f) => ({ ...f, trangThai: val }))}
                        options={[
                          { value: 'Đã đặt', label: 'Đã đặt' },
                          { value: 'Đã hoàn thành', label: 'Đã hoàn thành' },
                          { value: 'Hủy', label: 'Hủy' },
                        ]}
                      />
                    </Col>
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Từ ngày</Text>
                      <Input
                        type="date"
                        value={bookingFilters.tuNgay}
                        onChange={(e) => setBookingFilters((f) => ({ ...f, tuNgay: e.target.value }))}
                      />
                    </Col>
                    <Col xs={12} sm={6} md={4}>
                      <Text type="secondary" style={{ fontSize: 12 }}>Đến ngày</Text>
                      <Input
                        type="date"
                        value={bookingFilters.denNgay}
                        onChange={(e) => setBookingFilters((f) => ({ ...f, denNgay: e.target.value }))}
                      />
                    </Col>
                    <Col xs={24} md={4}>
                      <Space>
                        <Button
                          type="primary"
                          icon={<SearchOutlined />}
                          onClick={() => { setBookingsPage(1); fetchBookings(1, bookingsSize); }}
                        >
                          Lọc
                        </Button>
                        <Button
                          onClick={() => {
                            setBookingFilters({ maHV: '', maHLV: '', trangThai: undefined, tuNgay: '', denNgay: '' });
                            setBookingsPage(1);
                          }}
                        >
                          Xóa lọc
                        </Button>
                      </Space>
                    </Col>
                  </Row>
                </Card>

                {cancelFeedback && (
                  <Alert
                    type={cancelFeedback.type}
                    showIcon
                    closable
                    message={cancelFeedback.text}
                    onClose={() => setCancelFeedback(null)}
                    style={{ marginBottom: 12 }}
                  />
                )}

                <Table
                  rowKey="maLH"
                  size="small"
                  loading={bookingsLoading}
                  columns={bookingColumns}
                  dataSource={bookings}
                  scroll={{ x: 1060 }}
                  pagination={{
                    current: bookingsPage,
                    pageSize: bookingsSize,
                    total: bookingsTotal,
                    showSizeChanger: true,
                    locale: { items_per_page: '/ trang' },
                    showTotal: (t) => `Tổng ${t} lịch hẹn`,
                    onChange: (p, s) => {
                      setBookingsPage(p);
                      setBookingsSize(s);
                    },
                  }}
                />
              </div>
            ),
          },
        ]}
      />

      {/* Modal Đặt lịch PT mới (F17) */}
      <Modal
        title="Đặt lịch hẹn PT mới"
        open={bookModalOpen}
        onCancel={() => setBookModalOpen(false)}
        onOk={() => bookForm.submit()}
        okText="Xác nhận đặt lịch"
        cancelText="Đóng"
        confirmLoading={bookSubmitting}
        width={640}
      >
        {bookError && (
          <Alert
            type="error"
            showIcon
            message="Không thể đặt lịch PT"
            description={bookError}
            style={{ marginBottom: 12 }}
          />
        )}

        <Form form={bookForm} layout="vertical" onFinish={handleSubmitBooking}>
          <Row gutter={12} align="bottom">
            <Col span={16}>
              <Form.Item
                label="Mã hội viên"
                name="maHV"
                rules={[{ required: true, message: 'Vui lòng nhập mã hội viên' }]}
              >
                <Input placeholder="Nhập mã hội viên" prefix={<UserOutlined />} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item>
                <Button
                  block
                  icon={<SearchOutlined />}
                  loading={pkgLoading}
                  onClick={handleLookupPackages}
                >
                  Tra gói PT
                </Button>
              </Form.Item>
            </Col>
          </Row>

          {memberInfo && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message={`Hội viên: ${memberInfo.hoTen} (${memberInfo.maHV}) · SĐT: ${memberInfo.sdt}`}
              description={
                memberPackages.length > 0 ? (
                  <Space direction="vertical" size={4} style={{ width: '100%', marginTop: 4 }}>
                    <Text style={{ fontSize: 12 }}>Chọn nhanh gói PT 1-1 đang hiệu lực:</Text>
                    <Space wrap>
                      {memberPackages.map((pkg) => (
                        <Tag
                          key={`${pkg.maHD}-${pkg.stt}`}
                          color={(pkg.soBuoiPTConLai ?? 0) > 0 ? 'green' : 'red'}
                          style={{ cursor: 'pointer' }}
                          onClick={() => bookForm.setFieldsValue({ maHD: pkg.maHD, stt: pkg.stt })}
                        >
                          {pkg.maHD} #{pkg.stt} · {pkg.tenGoi} (còn {pkg.soBuoiPTConLai}/{pkg.soBuoiPT} buổi · hạn {pkg.ngayHetHan})
                        </Tag>
                      ))}
                    </Space>
                  </Space>
                ) : (
                  'Hội viên chưa có gói PT 1-1 nào đang hiệu lực.'
                )
              }
            />
          )}

          <Row gutter={12}>
            <Col span={16}>
              <Form.Item
                label="Mã hóa đơn gói PT"
                name="maHD"
                rules={[{ required: true, message: 'Vui lòng nhập mã hóa đơn' }]}
              >
                <Input placeholder="Nhập mã hóa đơn" />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label="Dòng gói"
                name="stt"
                rules={[{ required: true, message: 'Nhập STT' }]}
              >
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={10}>
              <Form.Item
                label="Chi nhánh"
                name="maCN"
                rules={[{ required: true, message: 'Thiếu chi nhánh' }]}
              >
                <Input disabled />
              </Form.Item>
            </Col>
            <Col span={14}>
              <Form.Item
                label="Huấn luyện viên"
                name="maHLV"
                rules={[{ required: true, message: 'Vui lòng chọn hoặc nhập MaHLV' }]}
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Chọn HLV tại chi nhánh"
                  options={trainerOptions}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                label="Ngày tập"
                name="ngay"
                rules={[{ required: true, message: 'Chọn ngày tập' }]}
              >
                <Input type="date" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="Giờ bắt đầu"
                name="gio"
                tooltip="Phải đặt trước tối thiểu 24 giờ và nằm trọn 60 phút trong giờ mở cửa chi nhánh"
                rules={[
                  { required: true, message: 'Nhập giờ bắt đầu' },
                  { pattern: /^\d{2}:\d{2}(:\d{2})?$/, message: 'Định dạng HH:mm hoặc HH:mm:ss' },
                ]}
              >
                <Input placeholder="09:00:00" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>

      {/* Modal xem nhanh & hủy lịch khi click vào ô đã đặt trên lưới */}
      <Modal
        title={inspectBooking ? `Chi tiết lịch hẹn #${inspectBooking.maLH}` : 'Chi tiết lịch hẹn'}
        open={Boolean(inspectBooking)}
        onCancel={() => setInspectBooking(null)}
        footer={[
          <Button key="close" onClick={() => setInspectBooking(null)}>Đóng</Button>,
          inspectBooking && canCancelRow(inspectBooking) && (
            <Popconfirm
              key="cancel"
              title={`Xác nhận hủy lịch #${inspectBooking.maLH}?`}
              description="Hủy trước giờ tập ít nhất 24 giờ để được hoàn một buổi PT."
              okText="Hủy lịch"
              cancelText="Không"
              okButtonProps={{ danger: true }}
              onConfirm={() => handleCancelBooking(inspectBooking.maLH)}
            >
              <Button danger loading={cancellingId === inspectBooking.maLH}>Hủy lịch hẹn</Button>
            </Popconfirm>
          ),
        ]}
      >
        {inspectBooking && (
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Mã lịch hẹn">#{inspectBooking.maLH}</Descriptions.Item>
            <Descriptions.Item label="Hội viên">{inspectBooking.tenHoiVien} ({inspectBooking.maHV})</Descriptions.Item>
            <Descriptions.Item label="HLV">{inspectBooking.tenHLV} ({inspectBooking.maHLV})</Descriptions.Item>
            <Descriptions.Item label="Gói PT">{inspectBooking.maHD} · STT {inspectBooking.stt}</Descriptions.Item>
            <Descriptions.Item label="Thời gian tập">{formatWallClockDisplay(inspectBooking.ngayGioTap)}</Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <Tag color={STATUS_COLOR[inspectBooking.trangThai] || 'default'}>{inspectBooking.trangThai}</Tag>
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}
