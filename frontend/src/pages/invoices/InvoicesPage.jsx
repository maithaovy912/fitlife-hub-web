import { formatVnd, formatDateTime, formatDate } from '../../utils/displayFormat';
import CalendarDateInput from '../../components/CalendarDateInput';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Divider,
  Empty,
  Input,
  Modal,
  Radio,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  EyeOutlined,
  PlusOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../../constants/roles';

const { Title, Text } = Typography;

// Dữ liệu demo cũ có thể chứa nhãn kịch bản GroupX trong họ tên.
function InvoiceMemberName({ name }) {
  const scenario = name?.match(/ (GroupX (?:Còn Hạn|Hết Hạn))$/u);
  if (!scenario) return <Text strong>{name}</Text>;
  return (
    <>
      <Text strong>{name.slice(0, scenario.index)}</Text>
      <div>
        <Text type="secondary">{scenario[1]}</Text>
      </div>
    </>
  );
}

const STATUS_COLOR = {
  'Chờ thanh toán': 'warning',
  'Đã thanh toán': 'success',
  'Đã hủy': 'default',
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function openReceiptPrintWindow(detail) {
  if (!detail) return;
  const win = window.open('', '_blank', 'width=760,height=860');
  if (!win) {
    message.warning('Trình duyệt đang chặn cửa sổ in, vui lòng cho phép popup');
    return;
  }

  const spRows = (detail.chiTietSanPham || [])
    .map(
      (r) => `
      <tr>
        <td>${escapeHtml(r.maSP)}</td>
        <td>${escapeHtml(r.tenSP)}</td>
        <td style="text-align:center">${r.soLuong}</td>
        <td style="text-align:right;white-space:nowrap">${escapeHtml(formatVnd(r.donGia))}</td>
        <td style="text-align:right;white-space:nowrap">${escapeHtml(formatVnd(r.thanhTien))}</td>
      </tr>
    `,
    )
    .join('');

  const goiRows = (detail.chiTietGoi || [])
    .map(
      (g) => `
      <tr>
        <td style="text-align:center">${g.stt}</td>
        <td>${escapeHtml(g.maGoi)} — ${escapeHtml(g.tenGoi)} (${escapeHtml(g.loaiGoi)})</td>
        <td>${escapeHtml(formatDate(g.ngayBatDau))} → ${escapeHtml(formatDate(g.ngayHetHan))}</td>
        <td style="text-align:center">${g.soBuoiPTConLai ?? '—'}</td>
        <td style="text-align:right;white-space:nowrap">${escapeHtml(formatVnd(g.donGia))}</td>
      </tr>
    `,
    )
    .join('');

  const html = `<!doctype html>
  <html lang="vi">
  <head>
    <meta charset="utf-8" />
    <title>Phiếu thu ${escapeHtml(detail.maHD)}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #111; margin: 24px; font-size: 13px; }
      h2 { margin: 0 0 4px; text-align: center; }
      .sub { text-align: center; color: #555; margin-bottom: 16px; }
      .meta { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      .meta td { padding: 4px 6px; vertical-align: top; }
      table.grid { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      table.grid th, table.grid td { border: 1px solid #ccc; padding: 6px 8px; }
      table.grid th { background: #f3f6fa; text-align: left; }
      .total { text-align: right; font-size: 15px; margin-top: 12px; }
      .foot { margin-top: 24px; text-align: center; color: #666; font-size: 12px; }
    </style>
  </head>
  <body>
    <h2>FITLIFE HUB — PHIẾU THU HÓA ĐƠN</h2>
    <div class="sub">${escapeHtml(detail.tenCN)} (${escapeHtml(detail.maCN)})</div>
    <table class="meta">
      <tr><td><strong>Mã hóa đơn:</strong> ${escapeHtml(detail.maHD)}</td><td><strong>Trạng thái:</strong> ${escapeHtml(detail.trangThai)}</td></tr>
      <tr><td><strong>Hội viên:</strong> ${escapeHtml(detail.hoTen)} (${escapeHtml(detail.maHV)})</td><td><strong>SĐT:</strong> ${escapeHtml(detail.sdt)}</td></tr>
      <tr><td><strong>Nhân viên lập:</strong> ${escapeHtml(detail.tenNVLap)} (${escapeHtml(detail.maNVLap)})</td><td><strong>Ngày lập:</strong> ${escapeHtml(formatDateTime(detail.ngayLap))}</td></tr>
      <tr><td><strong>Hình thức TT:</strong> ${escapeHtml(detail.hinhThucThanhToan || '—')}</td><td><strong>Ngày thanh toán:</strong> ${escapeHtml(formatDateTime(detail.ngayThanhToan))}</td></tr>
    </table>
    ${
      detail.chiTietSanPham?.length
        ? `
      <h4>Chi tiết Sản phẩm</h4>
      <table class="grid">
        <thead><tr><th>Mã SP</th><th>Tên sản phẩm</th><th style="text-align:center">SL</th><th style="text-align:right">Đơn giá</th><th style="text-align:right">Thành tiền</th></tr></thead>
        <tbody>${spRows}</tbody>
      </table>`
        : ''
    }
    ${
      detail.chiTietGoi?.length
        ? `
      <h4>Chi tiết Gói dịch vụ</h4>
      <table class="grid">
        <thead><tr><th>STT</th><th>Gói dịch vụ</th><th>Thời hạn</th><th style="text-align:center">Buổi PT</th><th style="text-align:right">Đơn giá</th></tr></thead>
        <tbody>${goiRows}</tbody>
      </table>`
        : ''
    }
    <div class="total">
      <div>Tỷ lệ giảm giá: <strong>${(Number(detail.tyLeGiamGia) * 100).toFixed(2)}%</strong></div>
      <div style="margin-top:4px;font-size:17px">Tổng thanh toán: <strong style="white-space:nowrap">${escapeHtml(formatVnd(detail.tongThanhToan))}</strong></div>
    </div>
    <div class="foot">Hóa đơn đã thanh toán không hỗ trợ hủy trên hệ thống. Cảm ơn quý khách!</div>
  </body>
  </html>`;

  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
}

export default function InvoicesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canUsePos = hasAnyRole(user, ACCESS.pos);
  const [searchParams, setSearchParams] = useSearchParams();
  const routeMaHD = searchParams.get('maHD') || '';

  const [lastLatencyMs, setLastLatencyMs] = useState(null);
  const [filters, setFilters] = useState({
    maHD: routeMaHD,
    sdt: '',
    maHV: '',
    trangThai: undefined,
    tuNgay: '',
    denNgay: '',
  });
  const [appliedFilters, setAppliedFilters] = useState({
    maHD: routeMaHD,
    sdt: '',
    maHV: '',
    trangThai: undefined,
    tuNgay: '',
    denNgay: '',
  });

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(15);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [payMethod, setPayMethod] = useState('Tiền mặt');
  const [paying, setPaying] = useState(false);

  const fetchInvoices = useCallback(
    async (pageOverride, sizeOverride) => {
      setLoading(true);
      setError('');
      try {
        const p = pageOverride ?? page;
        const s = sizeOverride ?? size;
        const params = { page: p, size: s };
        if (user?.maCN) params.maCN = user.maCN;
        if (appliedFilters.maHD.trim()) params.maHD = appliedFilters.maHD.trim();
        if (appliedFilters.sdt.trim()) params.sdt = appliedFilters.sdt.trim();
        if (appliedFilters.maHV.trim()) params.maHV = appliedFilters.maHV.trim();
        if (appliedFilters.trangThai) params.trangThai = appliedFilters.trangThai;
        if (appliedFilters.tuNgay) params.tuNgay = appliedFilters.tuNgay;
        if (appliedFilters.denNgay) params.denNgay = appliedFilters.denNgay;

        const res = await api.get('/invoices', { params });
        setItems(res.data?.items || []);
        setTotal(res.data?.total || 0);
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      } catch (err) {
        setError(err?.message || 'Không thể tải danh sách hóa đơn');
      } finally {
        setLoading(false);
      }
    },
    [appliedFilters, page, size, user?.maCN],
  );

  const openDetailModal = useCallback(async (maHD) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    try {
      const res = await api.get(`/invoices/${encodeURIComponent(maHD)}`);
      setDetailData(res.data);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      message.error(err?.message || 'Không thể tải chi tiết hóa đơn');
      setDetailModalOpen(false);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  useEffect(() => {
    if (routeMaHD) {
      setFilters((p) => ({ ...p, maHD: routeMaHD }));
      setAppliedFilters((p) => ({ ...p, maHD: routeMaHD }));
      openDetailModal(routeMaHD);
    }
  }, [routeMaHD, openDetailModal]);

  const handleSearch = () => {
    setPage(1);
    const cleanMaHD = filters.maHD.trim();
    setSearchParams(cleanMaHD ? { maHD: cleanMaHD } : {});
    setAppliedFilters({ ...filters });
  };

  const handlePayPendingFromDetail = async () => {
    if (!detailData?.maHD || paying) return;
    setPaying(true);
    try {
      const res = await api.post(`/invoices/${encodeURIComponent(detailData.maHD)}/pay`, {
        hinhThucThanhToan: payMethod,
      });
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      message.success(`Đã thanh toán hóa đơn ${detailData.maHD}`);
      await Promise.all([openDetailModal(detailData.maHD), fetchInvoices()]);
    } catch (err) {
      message.error(err?.message || 'Không thể thanh toán hóa đơn');
    } finally {
      setPaying(false);
    }
  };

  const columns = [
    {
      title: 'Mã hóa đơn',
      dataIndex: 'maHD',
      key: 'maHD',
      width: 155,
      render: (v) => <Text strong>{v}</Text>,
    },
    {
      title: 'Ngày lập',
      dataIndex: 'ngayLap',
      key: 'ngayLap',
      width: 155,
      render: formatDateTime,
    },
    {
      title: 'Hội viên',
      key: 'member',
      render: (_, r) => (
        <div>
          <InvoiceMemberName name={r.hoTen} />
          <div>
            <Text type="secondary" style={{ fontSize: 13 }}>
              {r.maHV} · {r.sdt}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Giảm giá',
      dataIndex: 'tyLeGiamGia',
      className: 'numeric-value',
      key: 'tyLeGiamGia',
      width: 95,
      align: 'right',
      render: (v) => `${(Number(v) * 100).toFixed(2)}%`,
    },
    {
      title: 'Tổng thanh toán',
      dataIndex: 'tongThanhToan',
      className: 'numeric-value',
      key: 'tongThanhToan',
      width: 145,
      align: 'right',
      render: (v) => <Text strong>{formatVnd(v)}</Text>,
    },
    {
      title: 'Hình thức TT',
      dataIndex: 'hinhThucThanhToan',
      key: 'hinhThucThanhToan',
      width: 115,
      render: (v) => v || '—',
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      width: 135,
      render: (v) => <Tag color={STATUS_COLOR[v] || 'default'}>{v}</Tag>,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 145,
      fixed: 'right',
      render: (_, r) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => openDetailModal(r.maHD)}>
          Chi tiết / In lại
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ display: 'flex' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Space align="center" wrap>
            <Title className="page-title" level={1} style={{ margin: 0 }}>
              Hóa đơn
            </Title>
            {user?.maCN && <Tag color="blue">Chi nhánh {user.maCN}</Tag>}
            {lastLatencyMs !== null && <Tag icon={<ThunderboltOutlined />}>Phản hồi {lastLatencyMs} ms</Tag>}
          </Space>
          <div style={{ marginTop: 4 }}>
            <Text type="secondary">
              Tra cứu hóa đơn tại chi nhánh phát hành, xem chi tiết và in lại phiếu thu.
            </Text>
          </div>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={() => fetchInvoices()}>
            Làm mới
          </Button>
          {canUsePos && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/pos')}>
              Mở POS lập hóa đơn
            </Button>
          )}
        </Space>
      </div>

      <Alert type="info" showIcon message="Không thể hủy hóa đơn đã thanh toán." />

      <Card size="small">
        <Space wrap>
          <Input
            allowClear
            placeholder="Mã hóa đơn (HD...)"
            value={filters.maHD}
            onChange={(e) => setFilters((p) => ({ ...p, maHD: e.target.value }))}
            onPressEnter={handleSearch}
            style={{ width: 175 }}
          />
          <Input
            allowClear
            placeholder="SĐT hội viên"
            value={filters.sdt}
            onChange={(e) => setFilters((p) => ({ ...p, sdt: e.target.value }))}
            onPressEnter={handleSearch}
            style={{ width: 135 }}
          />
          <Input
            allowClear
            placeholder="Mã hội viên"
            value={filters.maHV}
            onChange={(e) => setFilters((p) => ({ ...p, maHV: e.target.value }))}
            onPressEnter={handleSearch}
            style={{ width: 135 }}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            value={filters.trangThai}
            onChange={(val) => setFilters((p) => ({ ...p, trangThai: val }))}
            options={[
              { value: 'Chờ thanh toán', label: 'Chờ thanh toán' },
              { value: 'Đã thanh toán', label: 'Đã thanh toán' },
              { value: 'Đã hủy', label: 'Đã hủy' },
            ]}
            style={{ width: 155 }}
          />
          <CalendarDateInput
            value={filters.tuNgay}
            onChange={(value) => setFilters((p) => ({ ...p, tuNgay: value }))}
            title="Từ ngày"
            style={{ width: 145 }}
          />
          <CalendarDateInput
            value={filters.denNgay}
            onChange={(value) => setFilters((p) => ({ ...p, denNgay: value }))}
            title="Đến ngày"
            style={{ width: 145 }}
          />
          <Button icon={<SearchOutlined />} onClick={handleSearch}>
            Tra cứu
          </Button>
        </Space>
      </Card>

      {error && <Alert type="error" showIcon message={error} />}

      <Card>
        <Table
          rowKey="maHD"
          columns={columns}
          dataSource={items}
          loading={loading}
          scroll={{ x: 960 }}
          locale={{ emptyText: <Empty description="Không tìm thấy hóa đơn phù hợp tại chi nhánh" /> }}
          pagination={{
            current: page,
            pageSize: size,
            total,
            showSizeChanger: true,
            locale: { items_per_page: '/ trang' },
            pageSizeOptions: [10, 15, 30, 50],
            showTotal: (cnt) => `${cnt} hóa đơn`,
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== size ? 1 : nextPage);
              setSize(nextSize);
            },
          }}
        />
      </Card>

      <Modal
        open={detailModalOpen}
        width={760}
        title={detailData ? `Chi tiết Hóa đơn · ${detailData.maHD}` : 'Đang tải chi tiết hóa đơn...'}
        onCancel={() => setDetailModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setDetailModalOpen(false)}>
            Đóng
          </Button>,
          detailData && (
            <Button
              key="print"
              type="primary"
              icon={<PrinterOutlined />}
              onClick={() => openReceiptPrintWindow(detailData)}
            >
              In lại phiếu thu
            </Button>
          ),
        ]}
      >
        {detailLoading ? (
          <Card loading />
        ) : detailData ? (
          <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
            <Descriptions size="small" bordered column={{ xs: 1, sm: 2 }}>
              <Descriptions.Item label="Mã hóa đơn">
                <Text strong>{detailData.maHD}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Chi nhánh phát hành">
                {detailData.tenCN} ({detailData.maCN})
              </Descriptions.Item>
              <Descriptions.Item label="Hội viên">
                {detailData.hoTen} ({detailData.maHV})
              </Descriptions.Item>
              <Descriptions.Item label="SĐT">{detailData.sdt}</Descriptions.Item>
              <Descriptions.Item label="Nhân viên lập">
                {detailData.tenNVLap} ({detailData.maNVLap})
              </Descriptions.Item>
              <Descriptions.Item label="Ngày lập">{formatDateTime(detailData.ngayLap)}</Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                <Tag color={STATUS_COLOR[detailData.trangThai] || 'default'}>{detailData.trangThai}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Thanh toán">
                {detailData.hinhThucThanhToan
                  ? `${detailData.hinhThucThanhToan} · ${formatDateTime(detailData.ngayThanhToan)}`
                  : 'Chưa thanh toán'}
              </Descriptions.Item>
              <Descriptions.Item label="Tỷ lệ giảm giá">
                <strong className="numeric-value">{`${(Number(detailData.tyLeGiamGia) * 100).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Tổng thanh toán">
                <Text strong className="invoice-amount" style={{ color: '#cf1322', fontSize: 16 }}>
                  {formatVnd(detailData.tongThanhToan)}
                </Text>
              </Descriptions.Item>
            </Descriptions>

            {detailData.chiTietSanPham?.length > 0 && (
              <>
                <Divider orientation="left" style={{ margin: '4px 0' }}>
                  Chi tiết Sản phẩm
                </Divider>
                <Table
                  size="small"
                  rowKey="maSP"
                  pagination={false}
                  className="invoice-lines"
                  scroll={{ x: 'max-content' }}
                  dataSource={detailData.chiTietSanPham}
                  columns={[
                    { title: 'Mã SP', dataIndex: 'maSP', width: 90 },
                    { title: 'Tên sản phẩm', dataIndex: 'tenSP' },
                    {
                      title: 'SL',
                      dataIndex: 'soLuong',
                      className: 'numeric-value',
                      width: 60,
                      align: 'center',
                    },
                    {
                      title: 'Đơn giá',
                      dataIndex: 'donGia',
                      className: 'numeric-value',
                      width: 120,
                      align: 'right',
                      render: formatVnd,
                    },
                    {
                      title: 'Thành tiền',
                      dataIndex: 'thanhTien',
                      className: 'numeric-value',
                      width: 130,
                      align: 'right',
                      render: formatVnd,
                    },
                  ]}
                />
              </>
            )}

            {detailData.chiTietGoi?.length > 0 && (
              <>
                <Divider orientation="left" style={{ margin: '4px 0' }}>
                  Chi tiết Gói dịch vụ
                </Divider>
                <Table
                  size="small"
                  rowKey="stt"
                  pagination={false}
                  className="invoice-lines"
                  scroll={{ x: 'max-content' }}
                  dataSource={detailData.chiTietGoi}
                  columns={[
                    { title: 'STT', dataIndex: 'stt', width: 55 },
                    {
                      title: 'Gói dịch vụ',
                      dataIndex: 'tenGoi',
                      render: (v, r) => `${r.maGoi} · ${v} (${r.loaiGoi})`,
                    },
                    {
                      title: 'Thời hạn',
                      key: 'dates',
                      render: (_, r) => `${formatDate(r.ngayBatDau)} → ${formatDate(r.ngayHetHan)}`,
                    },
                    {
                      title: 'Buổi PT',
                      dataIndex: 'soBuoiPTConLai',
                      className: 'numeric-value',
                      width: 75,
                      align: 'center',
                      render: (v) => v ?? '—',
                    },
                    {
                      title: 'Đơn giá',
                      dataIndex: 'donGia',
                      className: 'numeric-value',
                      width: 115,
                      align: 'right',
                      render: formatVnd,
                    },
                    {
                      title: 'Trạng thái',
                      dataIndex: 'trangThai',
                      width: 115,
                      render: (v) => <Tag color={v === 'Đang hiệu lực' ? 'green' : 'default'}>{v}</Tag>,
                    },
                  ]}
                />
              </>
            )}

            {detailData.trangThai === 'Chờ thanh toán' && canUsePos && (
              <Card size="small" title="Thu tiền hóa đơn đang chờ">
                <Space wrap>
                  <Radio.Group
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    optionType="button"
                    options={[
                      { value: 'Tiền mặt', label: 'Tiền mặt' },
                      { value: 'VNPay', label: 'VNPay' },
                      { value: 'Thẻ', label: 'Thẻ' },
                    ]}
                  />
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    loading={paying}
                    onClick={handlePayPendingFromDetail}
                  >
                    Xác nhận thanh toán ({formatVnd(detailData.tongThanhToan)})
                  </Button>
                </Space>
              </Card>
            )}
          </Space>
        ) : null}
      </Modal>
    </Space>
  );
}
