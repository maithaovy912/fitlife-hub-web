import { formatVnd, formatDateTime, formatDate } from '../../utils/displayFormat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Empty,
  Input,
  InputNumber,
  Radio,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  CheckCircleOutlined,
  DeleteOutlined,
  FileDoneOutlined,
  PlusOutlined,
  PrinterOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShoppingCartOutlined,
  ThunderboltOutlined,
  UserOutlined,
} from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

import { buildCreatePayload, roundVnd2 } from './cart';

const { Title, Text } = Typography;

export default function PosPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSalesOnly = user?.chucVu === ROLE.SALES;

  const [lastLatencyMs, setLastLatencyMs] = useState(null);

  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [products, setProducts] = useState([]);
  const [packages, setPackages] = useState([]);
  const [productQuery, setProductQuery] = useState('');
  const [productCategory, setProductCategory] = useState(undefined);
  const [packageType, setPackageType] = useState(undefined);
  const [catalogTab, setCatalogTab] = useState('products');

  const [memberKeyword, setMemberKeyword] = useState('');
  const [memberOptions, setMemberOptions] = useState([]);
  const [memberSearching, setMemberSearching] = useState(false);
  const [selectedMember, setSelectedMember] = useState(null);

  const [cartProducts, setCartProducts] = useState([]);
  const [cartPackages, setCartPackages] = useState([]);
  const [discountPercent, setDiscountPercent] = useState(0);

  const [pendingInvoices, setPendingInvoices] = useState([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [pendingPage, setPendingPage] = useState(1);
  const [pendingSize, setPendingSize] = useState(10);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [pendingError, setPendingError] = useState('');
  const [pendingSearch, setPendingSearch] = useState({ maHD: '', sdt: '' });
  const [appliedPendingSearch, setAppliedPendingSearch] = useState({ maHD: '', sdt: '' });

  const [activeInvoice, setActiveInvoice] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('Tiền mặt');
  const [paymentResult, setPaymentResult] = useState(null);
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(false);
  const [actionError, setActionError] = useState('');

  const memberReqSeqRef = useRef(0);
  const pendingReqSeqRef = useRef(0);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const res = await api.get('/invoices/pos-catalog');
      setProducts(res.data?.sanPham || []);
      setPackages(res.data?.goi || []);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      setCatalogError(err?.message || 'Không thể tải danh mục bán hàng POS');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const clearMemberSelection = useCallback(() => {
    memberReqSeqRef.current += 1;
    setMemberSearching(false);
    setSelectedMember(null);
    setMemberOptions([]);
    setMemberKeyword('');
  }, []);

  const loadPendingInvoices = useCallback(
    async (pageOverride, sizeOverride, searchOverride) => {
      const reqId = ++pendingReqSeqRef.current;
      setPendingLoading(true);
      setPendingError('');
      try {
        const page = pageOverride ?? pendingPage;
        const size = sizeOverride ?? pendingSize;
        const search = searchOverride ?? appliedPendingSearch;
        const params = { trangThai: 'Chờ thanh toán', page, size };
        if (user?.maCN) params.maCN = user.maCN;
        if (search.maHD.trim()) params.maHD = search.maHD.trim();
        if (search.sdt.trim()) params.sdt = search.sdt.trim();

        const res = await api.get('/invoices', { params });
        if (reqId !== pendingReqSeqRef.current) return;

        const items = res.data?.items || [];
        const total = res.data?.total ?? 0;

        if (items.length === 0 && page > 1) {
          const lastValidPage = total > 0 ? Math.max(1, Math.ceil(total / size)) : 1;
          if (total === 0) {
            setPendingInvoices([]);
            setPendingTotal(0);
          }
          setPendingPage(lastValidPage);
          return;
        }

        setPendingInvoices(items);
        setPendingTotal(total);
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      } catch (err) {
        if (reqId !== pendingReqSeqRef.current) return;
        setPendingError(err?.message || 'Không thể tải danh sách hóa đơn chờ thanh toán');
      } finally {
        if (reqId === pendingReqSeqRef.current) {
          setPendingLoading(false);
        }
      }
    },
    [pendingPage, pendingSize, appliedPendingSearch, user?.maCN],
  );

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    loadPendingInvoices();
  }, [loadPendingInvoices]);

  const handleSearchMember = async (kwOverride) => {
    const q = (kwOverride ?? memberKeyword).trim();
    if (!q) {
      message.warning('Nhập mã hội viên, họ tên, SĐT hoặc CCCD để tìm');
      return;
    }
    const reqId = ++memberReqSeqRef.current;
    setSelectedMember(null);
    setMemberOptions([]);
    setMemberSearching(true);
    try {
      const res = await api.get('/members/search', { params: { q, page: 1, size: 10 } });
      if (reqId !== memberReqSeqRef.current) return;

      const items = res.data?.items || [];
      setMemberOptions(items);
      if (items.length === 1) {
        setSelectedMember(items[0]);
      } else {
        setSelectedMember(null);
        if (items.length === 0) {
          message.info('Không tìm thấy hội viên phù hợp');
        }
      }
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      if (reqId !== memberReqSeqRef.current) return;
      setMemberOptions([]);
      setSelectedMember(null);
      message.error(err?.message || 'Không thể tìm kiếm hội viên');
    } finally {
      if (reqId === memberReqSeqRef.current) {
        setMemberSearching(false);
      }
    }
  };

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (productCategory && p.loaiSP !== productCategory) return false;
      if (q && !p.maSP.toLowerCase().includes(q) && !p.tenSP.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, productQuery, productCategory]);

  const filteredPackages = useMemo(() => {
    if (!packageType) return packages;
    return packages.filter((g) => g.loaiGoi === packageType);
  }, [packages, packageType]);

  const addProductToCart = (prod) => {
    if (prod.soLuongTon <= 0) {
      message.warning(`Sản phẩm ${prod.tenSP} đã hết tồn kho tại chi nhánh`);
      return;
    }
    if (paymentResult) {
      clearMemberSelection();
      setDiscountPercent(0);
    }
    setActiveInvoice(null);
    setPaymentResult(null);
    setActionError('');
    setCartProducts((prev) => {
      const existing = prev.find((i) => i.maSP === prod.maSP);
      if (existing) {
        if (existing.soLuong >= prod.soLuongTon) {
          message.warning(`Chỉ còn tối đa ${prod.soLuongTon} sản phẩm ${prod.tenSP} trong kho`);
          return prev;
        }
        return prev.map((i) => (i.maSP === prod.maSP ? { ...i, soLuong: i.soLuong + 1 } : i));
      }
      return [...prev, { ...prod, soLuong: 1 }];
    });
  };

  const addPackageToCart = (pkg) => {
    if (isSalesOnly) {
      message.error('Nhân viên bán hàng không có quyền bán gói dịch vụ');
      return;
    }
    if (paymentResult) {
      clearMemberSelection();
      setDiscountPercent(0);
    }
    setActiveInvoice(null);
    setPaymentResult(null);
    setActionError('');
    setCartPackages((prev) => {
      const existing = prev.find((i) => i.maGoi === pkg.maGoi);
      if (existing) {
        return prev.map((i) => (i.maGoi === pkg.maGoi ? { ...i, soLuong: i.soLuong + 1 } : i));
      }
      return [...prev, { ...pkg, soLuong: 1 }];
    });
  };

  const subtotalProducts = useMemo(
    () => cartProducts.reduce((sum, item) => sum + item.giaBan * item.soLuong, 0),
    [cartProducts],
  );
  const subtotalPackages = useMemo(
    () => cartPackages.reduce((sum, item) => sum + item.gia * item.soLuong, 0),
    [cartPackages],
  );
  const tamTinh = subtotalProducts + subtotalPackages;
  const tyLeGiamGia = roundVnd2(Math.min(100, Math.max(0, Number(discountPercent) || 0))) / 100;
  const normalizedRatio = Number(tyLeGiamGia.toFixed(4));
  const tongDuKien = roundVnd2(tamTinh * (1 - normalizedRatio));

  const handleCreateInvoice = async ({ skipPendingRefresh = false } = {}) => {
    if (creating || paying || memberSearching) return null;
    if (!selectedMember?.maHV) {
      setActionError('Vui lòng chọn hội viên trước khi lập hóa đơn');
      return null;
    }
    if (cartProducts.length + cartPackages.length === 0) {
      setActionError('Giỏ hàng trống — hãy chọn ít nhất 1 sản phẩm hoặc gói dịch vụ');
      return null;
    }

    setCreating(true);
    setActionError('');
    setPaymentResult(null);
    try {
      const res = await api.post(
        '/invoices',
        buildCreatePayload(selectedMember, user, normalizedRatio, cartProducts, cartPackages),
      );
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      setActiveInvoice(res.data);
      clearMemberSelection();
      setCartProducts([]);
      setCartPackages([]);
      setDiscountPercent(0);
      message.success(
        `Đã lập hóa đơn ${res.data.maHD} (Chờ thanh toán · ${formatVnd(res.data.tongThanhToan)})`,
      );
      if (!skipPendingRefresh) {
        if (pendingPage !== 1) {
          setPendingPage(1);
        } else {
          loadPendingInvoices(1, pendingSize);
        }
      }
      return res.data;
    } catch (err) {
      const msg = err?.message || 'Không thể lập hóa đơn';
      setActionError(msg);
      message.error(msg);
      return null;
    } finally {
      setCreating(false);
    }
  };

  const handlePayInvoice = async (invoiceObj = activeInvoice) => {
    const maHD = invoiceObj?.maHD;
    if (!maHD || paying || creating) return;
    setPaying(true);
    setActionError('');
    try {
      const res = await api.post(`/invoices/${encodeURIComponent(maHD)}/pay`, {
        hinhThucThanhToan: paymentMethod,
      });
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      setPaymentResult(res.data);
      setActiveInvoice((prev) => (prev ? { ...prev, ...res.data, trangThai: 'Đã thanh toán' } : res.data));
      clearMemberSelection();
      setCartProducts([]);
      setCartPackages([]);
      setDiscountPercent(0);
      message.success(`Thanh toán thành công hóa đơn ${maHD}!`);
      await Promise.all([loadCatalog(), loadPendingInvoices()]);
    } catch (err) {
      const msg = err?.message || 'Thanh toán thất bại';
      setActionError(msg);
      message.error(msg);
      loadPendingInvoices();
    } finally {
      setPaying(false);
    }
  };

  const handleCreateAndPay = async () => {
    const created = await handleCreateInvoice({ skipPendingRefresh: true });
    if (created?.maHD) {
      await handlePayInvoice(created);
    }
  };

  const handleLoadExistingPending = async (maHD) => {
    if (!maHD) return;
    setActionError('');
    setPaymentResult(null);
    clearMemberSelection();
    try {
      const res = await api.get(`/invoices/${encodeURIComponent(maHD)}`);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      setActiveInvoice(res.data);
      message.info(`Đang mở hóa đơn chờ thanh toán ${maHD}`);
    } catch (err) {
      message.error(err?.message || 'Không thể tải hóa đơn');
    }
  };

  const handleResetPos = () => {
    clearMemberSelection();
    setCartProducts([]);
    setCartPackages([]);
    setDiscountPercent(0);
    setActiveInvoice(null);
    setPaymentResult(null);
    setActionError('');
  };

  const handlePendingSearch = () => {
    setPendingPage(1);
    setAppliedPendingSearch({ ...pendingSearch });
  };

  const handleResetPendingSearch = () => {
    const empty = { maHD: '', sdt: '' };
    setPendingSearch(empty);
    setPendingPage(1);
    setAppliedPendingSearch(empty);
  };

  return (
    <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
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
              Bán hàng POS
            </Title>
            {user?.maCN && <Tag color="blue">Chi nhánh {user.maCN}</Tag>}
            {lastLatencyMs !== null && <Tag icon={<ThunderboltOutlined />}>Phản hồi {lastLatencyMs} ms</Tag>}
          </Space>
          <div style={{ marginTop: 4 }}>
            <Text type="secondary">
              Khi xác nhận thanh toán, hệ thống trừ tồn kho, kích hoạt gói và tích điểm.
            </Text>
          </div>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              loadCatalog();
              loadPendingInvoices();
            }}
          >
            Tải lại kho &amp; danh mục
          </Button>
          <Button icon={<FileDoneOutlined />} onClick={() => navigate('/invoices')}>
            Tra cứu hóa đơn
          </Button>
        </Space>
      </div>

      {catalogError && <Alert type="error" showIcon message={catalogError} />}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
            <Card
              size="small"
              title={
                <Space>
                  <UserOutlined />
                  <span>Hội viên mua hàng</span>
                </Space>
              }
              extra={
                selectedMember && (
                  <Tag color="blue" closable onClose={() => setSelectedMember(null)}>
                    {selectedMember.maHV} · {selectedMember.tenHang} · {selectedMember.diemLoyalty} điểm
                  </Tag>
                )
              }
            >
              <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                <Space.Compact style={{ width: '100%' }}>
                  <Input
                    allowClear
                    placeholder="Mã hội viên, họ tên, số điện thoại hoặc CCCD"
                    value={memberKeyword}
                    onChange={(e) => setMemberKeyword(e.target.value)}
                    onPressEnter={() => handleSearchMember()}
                  />
                  <Button
                    icon={<SearchOutlined />}
                    loading={memberSearching}
                    onClick={() => handleSearchMember()}
                  >
                    Tìm hội viên
                  </Button>
                </Space.Compact>

                {memberOptions.length > 0 && (
                  <Select
                    allowClear
                    style={{ width: '100%' }}
                    placeholder="Chọn hội viên từ kết quả tìm kiếm"
                    value={selectedMember?.maHV}
                    onChange={(val) => {
                      const found = val ? memberOptions.find((m) => m.maHV === val) : null;
                      setSelectedMember(found || null);
                    }}
                    options={memberOptions.map((m) => ({
                      value: m.maHV,
                      label: `${m.maHV} — ${m.hoTen} · ${m.sdt} (${m.tenHang}, ${m.diemLoyalty} điểm)`,
                    }))}
                  />
                )}

                {selectedMember && (
                  <Descriptions size="small" bordered column={{ xs: 1, sm: 3 }}>
                    <Descriptions.Item label="Hội viên">{selectedMember.hoTen}</Descriptions.Item>
                    <Descriptions.Item label="Hạng">{selectedMember.tenHang}</Descriptions.Item>
                    <Descriptions.Item label="Điểm thưởng">
                      <strong className="numeric-value">{selectedMember.diemLoyalty}</strong>
                    </Descriptions.Item>
                  </Descriptions>
                )}
              </Space>
            </Card>

            <Card
              size="small"
              title={
                <Space>
                  <ShoppingCartOutlined />
                  <span>Sản phẩm và gói dịch vụ</span>
                </Space>
              }
            >
              <Tabs
                activeKey={catalogTab}
                onChange={setCatalogTab}
                items={[
                  {
                    key: 'products',
                    label: `Sản phẩm đang bán (${filteredProducts.length})`,
                    children: (
                      <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                        <Space wrap>
                          <Input
                            allowClear
                            placeholder="Tìm mã SP hoặc tên sản phẩm"
                            value={productQuery}
                            onChange={(e) => setProductQuery(e.target.value)}
                            style={{ width: 230 }}
                          />
                          <Select
                            allowClear
                            placeholder="Loại sản phẩm"
                            value={productCategory}
                            onChange={setProductCategory}
                            options={[
                              { value: 'Thực phẩm bổ sung', label: 'Thực phẩm bổ sung' },
                              { value: 'Bình nước', label: 'Bình nước' },
                              { value: 'Thảm yoga', label: 'Thảm yoga' },
                              { value: 'Phụ kiện khác', label: 'Phụ kiện khác' },
                            ]}
                            style={{ width: 175 }}
                          />
                        </Space>
                        <Table
                          size="small"
                          rowKey="maSP"
                          loading={catalogLoading}
                          dataSource={filteredProducts}
                          pagination={{ pageSize: 6, showSizeChanger: false }}
                          scroll={{ x: 540 }}
                          columns={[
                            {
                              title: 'Mã',
                              dataIndex: 'maSP',
                              width: 90,
                              render: (v) => <Text strong>{v}</Text>,
                            },
                            {
                              title: 'Tên sản phẩm',
                              dataIndex: 'tenSP',
                              render: (v, r) => (
                                <div>
                                  <Text strong>{v}</Text>
                                  <div>
                                    <Text type="secondary" style={{ fontSize: 13 }}>
                                      {r.loaiSP}
                                    </Text>
                                  </div>
                                </div>
                              ),
                            },
                            {
                              title: 'Giá',
                              dataIndex: 'giaBan',
                              className: 'numeric-value',
                              width: 115,
                              align: 'right',
                              render: formatVnd,
                            },
                            {
                              title: 'Tồn',
                              dataIndex: 'soLuongTon',
                              width: 75,
                              align: 'center',
                              render: (v, r) => (
                                <Tag color={v === 0 ? 'error' : v <= r.soLuongToiThieu ? 'warning' : 'green'}>
                                  {v}
                                </Tag>
                              ),
                            },
                            {
                              title: '',
                              key: 'add',
                              width: 85,
                              render: (_, r) => (
                                <Button
                                  size="small"
                                  type="primary"
                                  icon={<PlusOutlined />}
                                  disabled={r.soLuongTon <= 0}
                                  onClick={() => addProductToCart(r)}
                                >
                                  Thêm
                                </Button>
                              ),
                            },
                          ]}
                        />
                      </Space>
                    ),
                  },
                  {
                    key: 'packages',
                    label: `Gói dịch vụ (${filteredPackages.length})`,
                    children: (
                      <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                        {isSalesOnly && (
                          <Alert
                            type="warning"
                            showIcon
                            message="Nhân viên bán hàng chỉ được lập hóa đơn sản phẩm; bán gói dịch vụ thuộc Lễ tân hoặc Quản lý chi nhánh (SP11 mã 51114)."
                          />
                        )}
                        <Select
                          allowClear
                          placeholder="Lọc theo loại gói"
                          value={packageType}
                          onChange={setPackageType}
                          options={[
                            { value: 'Gym', label: 'Gym' },
                            { value: 'Yoga', label: 'Yoga' },
                            { value: 'GroupX', label: 'GroupX' },
                            { value: 'PT 1-1', label: 'PT 1-1' },
                            { value: 'Spa', label: 'Spa' },
                          ]}
                          style={{ width: 200 }}
                        />
                        <Table
                          size="small"
                          rowKey="maGoi"
                          loading={catalogLoading}
                          dataSource={filteredPackages}
                          pagination={{ pageSize: 6, showSizeChanger: false }}
                          scroll={{ x: 520 }}
                          columns={[
                            {
                              title: 'Mã',
                              dataIndex: 'maGoi',
                              width: 75,
                              render: (v) => <Text strong>{v}</Text>,
                            },
                            {
                              title: 'Tên gói',
                              dataIndex: 'tenGoi',
                              render: (v, r) => (
                                <div>
                                  <Text strong>{v}</Text>
                                  <div>
                                    <Text type="secondary" style={{ fontSize: 13 }}>
                                      {r.loaiGoi}
                                      {r.thoiHan ? ` · ${r.thoiHan} tháng` : ' · Trong ngày'}
                                      {r.soBuoiPT ? ` · ${r.soBuoiPT} buổi PT` : ''}
                                    </Text>
                                  </div>
                                </div>
                              ),
                            },
                            {
                              title: 'Giá',
                              dataIndex: 'gia',
                              className: 'numeric-value',
                              width: 120,
                              align: 'right',
                              render: formatVnd,
                            },
                            {
                              title: '',
                              key: 'add',
                              width: 85,
                              render: (_, r) => (
                                <Button
                                  size="small"
                                  type="primary"
                                  icon={<PlusOutlined />}
                                  disabled={isSalesOnly}
                                  onClick={() => addPackageToCart(r)}
                                >
                                  Thêm
                                </Button>
                              ),
                            },
                          ]}
                        />
                      </Space>
                    ),
                  },
                  {
                    key: 'pending',
                    label: `Hóa đơn chờ thanh toán (${pendingTotal})`,
                    children: (
                      <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                        <Space wrap>
                          <Input
                            allowClear
                            placeholder="Tìm Mã HĐ (HD...)"
                            value={pendingSearch.maHD}
                            onChange={(e) => setPendingSearch((p) => ({ ...p, maHD: e.target.value }))}
                            onPressEnter={handlePendingSearch}
                            style={{ width: 175 }}
                          />
                          <Input
                            allowClear
                            placeholder="SĐT hội viên"
                            value={pendingSearch.sdt}
                            onChange={(e) => setPendingSearch((p) => ({ ...p, sdt: e.target.value }))}
                            onPressEnter={handlePendingSearch}
                            style={{ width: 140 }}
                          />
                          <Button type="primary" icon={<SearchOutlined />} onClick={handlePendingSearch}>
                            Tìm hóa đơn chờ
                          </Button>
                          {(pendingSearch.maHD ||
                            pendingSearch.sdt ||
                            appliedPendingSearch.maHD ||
                            appliedPendingSearch.sdt) && (
                            <Button onClick={handleResetPendingSearch}>Xóa lọc</Button>
                          )}
                        </Space>
                        {pendingError && <Alert type="error" showIcon message={pendingError} />}
                        <Table
                          size="small"
                          rowKey="maHD"
                          loading={pendingLoading}
                          dataSource={pendingInvoices}
                          scroll={{ x: 560 }}
                          pagination={{
                            current: pendingPage,
                            pageSize: pendingSize,
                            total: pendingTotal,
                            showSizeChanger: true,
                            locale: { items_per_page: '/ trang' },
                            pageSizeOptions: [6, 10, 20, 50],
                            showTotal: (cnt) => `${cnt} hóa đơn chờ`,
                            onChange: (nextPage, nextSize) => {
                              setPendingPage(nextSize !== pendingSize ? 1 : nextPage);
                              setPendingSize(nextSize);
                            },
                          }}
                          locale={{
                            emptyText: <Empty description="Không có hóa đơn chờ thanh toán tại chi nhánh" />,
                          }}
                          columns={[
                            {
                              title: 'Mã HĐ',
                              dataIndex: 'maHD',
                              width: 145,
                              render: (v) => <Text strong>{v}</Text>,
                            },
                            { title: 'Ngày lập', dataIndex: 'ngayLap', width: 145, render: formatDateTime },
                            { title: 'Hội viên', dataIndex: 'hoTen', render: (v, r) => `${v} (${r.maHV})` },
                            {
                              title: 'Tổng tiền',
                              dataIndex: 'tongThanhToan',
                              className: 'numeric-value',
                              align: 'right',
                              render: formatVnd,
                            },
                            {
                              title: '',
                              key: 'pick',
                              width: 105,
                              render: (_, r) => (
                                <Button
                                  size="small"
                                  type="primary"
                                  onClick={() => handleLoadExistingPending(r.maHD)}
                                >
                                  Thu tiền
                                </Button>
                              ),
                            },
                          ]}
                        />
                      </Space>
                    ),
                  },
                ]}
              />
            </Card>
          </Space>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            size="small"
            title="Chi tiết hóa đơn"
            extra={
              <Button size="small" onClick={handleResetPos}>
                Làm mới phiếu
              </Button>
            }
          >
            {actionError && (
              <Alert type="error" showIcon message={actionError} style={{ marginBottom: 12 }} />
            )}

            {paymentResult ? (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                <Alert
                  type="success"
                  showIcon
                  message="Đã thanh toán"
                  description={<Text strong>{paymentResult.maHD}</Text>}
                />
                <Descriptions size="small" bordered column={1}>
                  <Descriptions.Item label="Hội viên">{activeInvoice?.maHV || '—'}</Descriptions.Item>
                  <Descriptions.Item label="Tổng thanh toán">
                    <Text strong>{formatVnd(paymentResult.tongThanhToan)}</Text>
                  </Descriptions.Item>
                  <Descriptions.Item label="Thanh toán">
                    {paymentResult.hinhThucThanhToan} · {formatDateTime(paymentResult.ngayThanhToan)}
                  </Descriptions.Item>
                  <Descriptions.Item label="Điểm thưởng sau thanh toán">
                    <Text strong>{paymentResult.diemLoyalty}</Text>
                    {paymentResult.tenHang && (
                      <Tag color="blue" style={{ marginLeft: 8 }}>
                        {paymentResult.tenHang}
                      </Tag>
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Chi tiêu 12 tháng">
                    <strong className="numeric-value">{formatVnd(paymentResult.tongChiTieu12T)}</strong>
                  </Descriptions.Item>
                  {paymentResult.tonKho?.length > 0 && (
                    <Descriptions.Item label="Tồn kho còn lại sau trừ">
                      <Space direction="vertical" size={2}>
                        {paymentResult.tonKho.map((k) => (
                          <Text key={k.maSP}>
                            {k.maSP} ({k.maCN}): còn <Text strong>{k.soLuongTon}</Text>
                          </Text>
                        ))}
                      </Space>
                    </Descriptions.Item>
                  )}
                  {paymentResult.goi?.length > 0 && (
                    <Descriptions.Item label="Gói đã kích hoạt">
                      <Space direction="vertical" size={4}>
                        {paymentResult.goi.map((g) => (
                          <div key={g.stt}>
                            <Tag color="green">{g.maGoi}</Tag>
                            <Text strong>{g.tenGoi}</Text> ({g.trangThai} · {formatDate(g.ngayBatDau)} →{' '}
                            {formatDate(g.ngayHetHan)}
                            {g.soBuoiPTConLai !== null && g.soBuoiPTConLai !== undefined
                              ? ` · ${g.soBuoiPTConLai} buổi PT`
                              : ''}
                            )
                          </div>
                        ))}
                      </Space>
                    </Descriptions.Item>
                  )}
                </Descriptions>
                <Space wrap>
                  <Button
                    type="primary"
                    icon={<PrinterOutlined />}
                    onClick={() => navigate(`/invoices?maHD=${encodeURIComponent(paymentResult.maHD)}`)}
                  >
                    Xem &amp; In phiếu thu
                  </Button>
                  <Button onClick={handleResetPos}>Tạo hóa đơn mới</Button>
                </Space>
              </Space>
            ) : activeInvoice ? (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                <Alert
                  type="info"
                  showIcon
                  message={`Hóa đơn ${activeInvoice.maHD} đang ở trạng thái: ${activeInvoice.trangThai}`}
                  description={`Khách hàng: ${activeInvoice.hoTen || activeInvoice.maHV} · Tổng thanh toán chuẩn SP11: ${formatVnd(activeInvoice.tongThanhToan)}`}
                />

                <Descriptions size="small" bordered column={2}>
                  <Descriptions.Item label="Mã hóa đơn">{activeInvoice.maHD}</Descriptions.Item>
                  <Descriptions.Item label="Chi nhánh">{activeInvoice.maCN}</Descriptions.Item>
                  <Descriptions.Item label="Giảm giá">
                    <strong className="numeric-value">{`${roundVnd2(activeInvoice.tyLeGiamGia * 100)}%`}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Tổng thanh toán">
                    <Text strong className="invoice-amount" style={{ color: '#cf1322', fontSize: 16 }}>
                      {formatVnd(activeInvoice.tongThanhToan)}
                    </Text>
                  </Descriptions.Item>
                </Descriptions>

                {activeInvoice.chiTietSanPham?.length > 0 && (
                  <Table
                    size="small"
                    rowKey="maSP"
                    pagination={false}
                    className="invoice-lines"
                    scroll={{ x: 'max-content' }}
                    dataSource={activeInvoice.chiTietSanPham}
                    columns={[
                      { title: 'Sản phẩm', dataIndex: 'tenSP' },
                      {
                        title: 'SL',
                        dataIndex: 'soLuong',
                        className: 'numeric-value',
                        width: 55,
                        align: 'center',
                      },
                      {
                        title: 'Thành tiền',
                        dataIndex: 'thanhTien',
                        className: 'numeric-value',
                        width: 115,
                        align: 'right',
                        render: formatVnd,
                      },
                    ]}
                  />
                )}

                {activeInvoice.chiTietGoi?.length > 0 && (
                  <Table
                    size="small"
                    rowKey="stt"
                    pagination={false}
                    className="invoice-lines"
                    scroll={{ x: 'max-content' }}
                    dataSource={activeInvoice.chiTietGoi}
                    columns={[
                      { title: 'STT', dataIndex: 'stt', width: 50 },
                      { title: 'Gói', dataIndex: 'tenGoi' },
                      {
                        title: 'Giá',
                        dataIndex: 'donGia',
                        className: 'numeric-value',
                        width: 115,
                        align: 'right',
                        render: formatVnd,
                      },
                    ]}
                  />
                )}

                <Divider style={{ margin: '8px 0' }} />

                <div>
                  <Text strong>Chọn hình thức thanh toán:</Text>
                  <div style={{ marginTop: 8 }}>
                    <Radio.Group
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      optionType="button"
                      buttonStyle="solid"
                      options={[
                        { value: 'Tiền mặt', label: 'Tiền mặt' },
                        { value: 'VNPay', label: 'VNPay' },
                        { value: 'Thẻ', label: 'Thẻ' },
                      ]}
                    />
                  </div>
                </div>

                <Button
                  type="primary"
                  size="large"
                  block
                  icon={<CheckCircleOutlined />}
                  loading={paying}
                  onClick={() => handlePayInvoice(activeInvoice)}
                >
                  Xác nhận thanh toán &amp; Trừ kho ({formatVnd(activeInvoice.tongThanhToan)})
                </Button>
              </Space>
            ) : (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                {cartProducts.length === 0 && cartPackages.length === 0 ? (
                  <Empty description="Chưa có sản phẩm hoặc gói dịch vụ trong giỏ" />
                ) : (
                  <Space direction="vertical" size="small" style={{ display: 'flex' }}>
                    {cartProducts.length > 0 && (
                      <Table
                        size="small"
                        rowKey="maSP"
                        pagination={false}
                        className="invoice-lines"
                        scroll={{ x: 430 }}
                        dataSource={cartProducts}
                        columns={[
                          { title: 'Sản phẩm', dataIndex: 'tenSP', render: (v, r) => `${r.maSP} · ${v}` },
                          {
                            title: 'SL',
                            key: 'qty',
                            width: 85,
                            render: (_, r) => (
                              <InputNumber
                                size="small"
                                min={1}
                                max={r.soLuongTon}
                                value={r.soLuong}
                                style={{ width: 65 }}
                                onChange={(val) => {
                                  const qty = Number.isInteger(val) && val >= 1 ? val : 1;
                                  setCartProducts((prev) =>
                                    prev.map((x) => (x.maSP === r.maSP ? { ...x, soLuong: qty } : x)),
                                  );
                                }}
                              />
                            ),
                          },
                          {
                            title: 'Tiền',
                            key: 'total',
                            className: 'numeric-value',
                            width: 135,
                            align: 'right',
                            render: (_, r) => formatVnd(r.giaBan * r.soLuong),
                          },
                          {
                            title: '',
                            key: 'del',
                            width: 36,
                            render: (_, r) => (
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() =>
                                  setCartProducts((prev) => prev.filter((x) => x.maSP !== r.maSP))
                                }
                              />
                            ),
                          },
                        ]}
                      />
                    )}

                    {cartPackages.length > 0 && (
                      <Table
                        size="small"
                        rowKey="maGoi"
                        pagination={false}
                        className="invoice-lines"
                        scroll={{ x: 430 }}
                        dataSource={cartPackages}
                        columns={[
                          {
                            title: 'Gói dịch vụ',
                            dataIndex: 'tenGoi',
                            render: (v, r) => `${r.maGoi} · ${v}`,
                          },
                          {
                            title: 'SL',
                            key: 'qty',
                            width: 85,
                            render: (_, r) => (
                              <InputNumber
                                size="small"
                                min={1}
                                max={10}
                                value={r.soLuong}
                                style={{ width: 65 }}
                                onChange={(val) => {
                                  const qty = Number.isInteger(val) && val >= 1 ? val : 1;
                                  setCartPackages((prev) =>
                                    prev.map((x) => (x.maGoi === r.maGoi ? { ...x, soLuong: qty } : x)),
                                  );
                                }}
                              />
                            ),
                          },
                          {
                            title: 'Tiền',
                            key: 'total',
                            className: 'numeric-value',
                            width: 135,
                            align: 'right',
                            render: (_, r) => formatVnd(r.gia * r.soLuong),
                          },
                          {
                            title: '',
                            key: 'del',
                            width: 36,
                            render: (_, r) => (
                              <Button
                                size="small"
                                type="text"
                                danger
                                icon={<DeleteOutlined />}
                                onClick={() =>
                                  setCartPackages((prev) => prev.filter((x) => x.maGoi !== r.maGoi))
                                }
                              />
                            ),
                          },
                        ]}
                      />
                    )}
                  </Space>
                )}

                <Divider style={{ margin: '8px 0' }} />

                <Row gutter={12} align="middle">
                  <Col span={12}>
                    <Text>Tỷ lệ giảm giá (%):</Text>
                  </Col>
                  <Col span={12}>
                    <InputNumber
                      min={0}
                      max={100}
                      step={0.01}
                      precision={2}
                      value={discountPercent}
                      onChange={(val) => setDiscountPercent(val ?? 0)}
                      addonAfter="%"
                      style={{ width: '100%' }}
                    />
                  </Col>
                </Row>

                <Descriptions size="small" bordered column={1}>
                  <Descriptions.Item label="Tạm tính">
                    <strong className="numeric-value">{formatVnd(tamTinh)}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item
                    label={`Giảm giá (${(normalizedRatio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%)`}
                  >
                    <strong className="numeric-value">{formatVnd(roundVnd2(tamTinh - tongDuKien))}</strong>
                  </Descriptions.Item>
                  <Descriptions.Item label="Tổng dự kiến">
                    <Text strong style={{ color: '#cf1322', fontSize: 16 }}>
                      {formatVnd(tongDuKien)}
                    </Text>
                  </Descriptions.Item>
                </Descriptions>

                <div>
                  <Text strong>Hình thức thanh toán (khi thu ngay):</Text>
                  <div style={{ marginTop: 6 }}>
                    <Radio.Group
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      optionType="button"
                      size="small"
                      options={[
                        { value: 'Tiền mặt', label: 'Tiền mặt' },
                        { value: 'VNPay', label: 'VNPay' },
                        { value: 'Thẻ', label: 'Thẻ' },
                      ]}
                    />
                  </div>
                </div>

                <Row gutter={8}>
                  <Col span={12}>
                    <Button
                      block
                      loading={creating}
                      disabled={paying || memberSearching}
                      onClick={() => handleCreateInvoice()}
                    >
                      Lập hóa đơn (Chờ TT)
                    </Button>
                  </Col>
                  <Col span={12}>
                    <Button
                      type="primary"
                      block
                      loading={creating || paying}
                      disabled={memberSearching}
                      icon={<CheckCircleOutlined />}
                      onClick={handleCreateAndPay}
                    >
                      Lập &amp; Thanh toán
                    </Button>
                  </Col>
                </Row>
              </Space>
            )}
          </Card>
        </Col>
      </Row>
    </Space>
  );
}
