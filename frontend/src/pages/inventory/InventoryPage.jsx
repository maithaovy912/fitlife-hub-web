import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Statistic,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import {
  EditOutlined,
  ExclamationCircleOutlined,
  InboxOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  ShopOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title, Text } = Typography;

const PRODUCT_TYPES = [
  'Thực phẩm bổ sung',
  'Bình nước',
  'Thảm yoga',
  'Phụ kiện khác',
];

const STOCK_STATUSES = ['Đang bán', 'Ngừng bán'];

const currencyFormatter = new Intl.NumberFormat('vi-VN');

function formatVnd(amount) {
  const num = Number(amount);
  return Number.isFinite(num) ? `${currencyFormatter.format(num)} ₫` : '—';
}

function formatDateTime(isoStr) {
  if (!isoStr) return '—';
  const clean = String(isoStr).replace('Z', '').replace('T', ' ').slice(0, 19);
  const [d, t] = clean.split(' ');
  if (!d) return clean;
  const [y, m, day] = d.split('-');
  return t ? `${day}/${m}/${y} ${t}` : `${day}/${m}/${y}`;
}

export default function InventoryPage() {
  const { user } = useAuth();
  const isManager = user?.chucVu === ROLE.BRANCH_MANAGER;

  const [activeTab, setActiveTab] = useState('stock');
  const [lastLatencyMs, setLastLatencyMs] = useState(null);

  // ---------- Tab 1 (F39): Tồn kho chi nhánh ----------
  const [stockFilters, setStockFilters] = useState({
    q: '',
    loaiSP: undefined,
    trangThai: undefined,
    lowStockOnly: false,
  });
  const [appliedStockFilters, setAppliedStockFilters] = useState({
    q: '',
    loaiSP: undefined,
    trangThai: undefined,
    lowStockOnly: false,
  });
  const [stockItems, setStockItems] = useState([]);
  const [stockSummary, setStockSummary] = useState({
    tongMatHang: 0,
    dangBan: 0,
    ngungBan: 0,
    sapHetHang: 0,
    hetHang: 0,
  });
  const [stockTotal, setStockTotal] = useState(0);
  const [stockPage, setStockPage] = useState(1);
  const [stockSize, setStockSize] = useState(15);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError, setStockError] = useState('');

  // Modal chỉnh tồn kho (PATCH /api/inventory/stock/:maCN/:maSP)
  const [editStockTarget, setEditStockTarget] = useState(null);
  const [stockSaving, setStockSaving] = useState(false);
  const [stockModalErr, setStockModalErr] = useState(null);
  const [stockForm] = Form.useForm();

  // Modal nhập sản phẩm danh mục vào tồn kho CN (POST /api/inventory/stock)
  const [initStockOpen, setInitStockOpen] = useState(false);
  const [initStockSaving, setInitStockSaving] = useState(false);
  const [initStockErr, setInitStockErr] = useState('');
  const [initStockForm] = Form.useForm();

  // ---------- Tab 2 (F26): Danh mục sản phẩm ----------
  const [productFilters, setProductFilters] = useState({ q: '', loaiSP: undefined });
  const [appliedProductFilters, setAppliedProductFilters] = useState({ q: '', loaiSP: undefined });
  const [products, setProducts] = useState([]);
  const [productsTotal, setProductsTotal] = useState(0);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState('');

  // Modal Tạo / Sửa sản phẩm (POST / PUT /api/inventory/products)
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [productSaving, setProductSaving] = useState(false);
  const [productModalErr, setProductModalErr] = useState(null);
  const [initOnCreate, setInitOnCreate] = useState(true);
  const [productForm] = Form.useForm();

  const fetchStock = useCallback(async (pageOverride, sizeOverride) => {
    setStockLoading(true);
    setStockError('');
    try {
      const page = pageOverride ?? stockPage;
      const size = sizeOverride ?? stockSize;
      const params = { page, size };
      if (user?.maCN) params.maCN = user.maCN;
      if (appliedStockFilters.q.trim()) params.q = appliedStockFilters.q.trim();
      if (appliedStockFilters.loaiSP) params.loaiSP = appliedStockFilters.loaiSP;
      if (appliedStockFilters.trangThai) params.trangThai = appliedStockFilters.trangThai;
      if (appliedStockFilters.lowStockOnly) params.lowStockOnly = 'true';

      const res = await api.get('/inventory/stock', { params });
      setStockItems(res.data?.items || []);
      setStockTotal(res.data?.total || 0);
      if (res.data?.summary) setStockSummary(res.data.summary);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      setStockError(err?.message || 'Không thể tải dữ liệu tồn kho chi nhánh');
    } finally {
      setStockLoading(false);
    }
  }, [appliedStockFilters, stockPage, stockSize, user?.maCN]);

  const fetchProducts = useCallback(async () => {
    setProductsLoading(true);
    setProductsError('');
    try {
      const params = { size: 500 };
      if (appliedProductFilters.q.trim()) params.q = appliedProductFilters.q.trim();
      if (appliedProductFilters.loaiSP) params.loaiSP = appliedProductFilters.loaiSP;

      const res = await api.get('/inventory/products', { params });
      setProducts(res.data?.items || []);
      setProductsTotal(res.data?.total || 0);
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
    } catch (err) {
      setProductsError(err?.message || 'Không thể tải danh mục sản phẩm');
    } finally {
      setProductsLoading(false);
    }
  }, [appliedProductFilters]);

  useEffect(() => {
    fetchStock();
  }, [fetchStock]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Sản phẩm trong danh mục chưa có trong danh sách tồn kho CN (nếu danh sách không lọc)
  const stockCodeSet = useMemo(() => new Set(stockItems.map((s) => s.maSP)), [stockItems]);

  const openEditStock = (record) => {
    setStockModalErr(null);
    setEditStockTarget(record);
    stockForm.resetFields();
    stockForm.setFieldsValue({
      soLuongTon: record.soLuongTon,
      soLuongToiThieu: record.soLuongToiThieu,
      soLuongToiDa: record.soLuongToiDa,
      trangThai: record.trangThai,
    });
  };

  const handleReloadAfterStockConflict = async () => {
    setStockModalErr(null);
    setEditStockTarget(null);
    await fetchStock();
  };

  const handleSaveStock = async (values) => {
    if (!editStockTarget || stockSaving) return;

    const patchPayload = {};
    if (values.soLuongTon !== editStockTarget.soLuongTon) patchPayload.soLuongTon = values.soLuongTon;
    if (values.soLuongToiThieu !== editStockTarget.soLuongToiThieu) patchPayload.soLuongToiThieu = values.soLuongToiThieu;
    if (values.soLuongToiDa !== editStockTarget.soLuongToiDa) patchPayload.soLuongToiDa = values.soLuongToiDa;
    if (values.trangThai !== editStockTarget.trangThai) patchPayload.trangThai = values.trangThai;

    if (Object.keys(patchPayload).length === 0) {
      message.info('Không có thay đổi nào để lưu');
      setEditStockTarget(null);
      return;
    }

    patchPayload.version = editStockTarget.version;
    setStockSaving(true);
    setStockModalErr(null);
    try {
      const res = await api.patch(
        `/inventory/stock/${encodeURIComponent(editStockTarget.maCN)}/${encodeURIComponent(editStockTarget.maSP)}`,
        patchPayload
      );
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      message.success(`Đã cập nhật tồn kho ${editStockTarget.maSP} (${res.data?.soLuongTon ?? editStockTarget.soLuongTon})`);
      setEditStockTarget(null);
      await fetchStock();
    } catch (err) {
      setStockModalErr({
        message: err?.message || 'Không thể cập nhật tồn kho',
        code: err?.data?.code,
      });
    } finally {
      setStockSaving(false);
    }
  };

  const openInitStockModal = () => {
    setInitStockErr('');
    initStockForm.resetFields();
    initStockForm.setFieldsValue({
      soLuongTon: 20,
      soLuongToiThieu: 5,
      soLuongToiDa: 100,
      trangThai: 'Đang bán',
    });
    setInitStockOpen(true);
  };

  const handleInitStock = async (values) => {
    if (initStockSaving) return;
    setInitStockSaving(true);
    setInitStockErr('');
    try {
      const res = await api.post('/inventory/stock', {
        maCN: user?.maCN,
        maSP: values.maSP,
        soLuongTon: values.soLuongTon,
        soLuongToiThieu: values.soLuongToiThieu,
        soLuongToiDa: values.soLuongToiDa,
        trangThai: values.trangThai,
      });
      if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
      message.success(`Đã thêm ${values.maSP} vào tồn kho ${user?.maCN}`);
      setInitStockOpen(false);
      await fetchStock(1, stockSize);
      setStockPage(1);
    } catch (err) {
      setInitStockErr(err?.message || 'Không thể khởi tạo tồn kho chi nhánh');
    } finally {
      setInitStockSaving(false);
    }
  };

  const openCreateProductModal = () => {
    setEditingProduct(null);
    setProductModalErr(null);
    setInitOnCreate(true);
    productForm.resetFields();
    productForm.setFieldsValue({
      loaiSP: PRODUCT_TYPES[0],
      soLuongTon: 20,
      soLuongToiThieu: 5,
      soLuongToiDa: 100,
    });
    setProductModalOpen(true);
  };

  const openEditProductModal = (record) => {
    setEditingProduct(record);
    setProductModalErr(null);
    setInitOnCreate(false);
    productForm.resetFields();
    productForm.setFieldsValue({
      tenSP: record.tenSP,
      loaiSP: record.loaiSP,
      giaBan: record.giaBan,
    });
    setProductModalOpen(true);
  };

  const handleReloadAfterProductConflict = async () => {
    setProductModalErr(null);
    setProductModalOpen(false);
    setEditingProduct(null);
    await Promise.all([fetchProducts(), fetchStock()]);
  };

  const handleSaveProduct = async (values) => {
    if (productSaving) return;
    const cleanName = values.tenSP.trim();
    if (
      editingProduct
      && cleanName === editingProduct.tenSP
      && values.loaiSP === editingProduct.loaiSP
      && values.giaBan === editingProduct.giaBan
    ) {
      message.info('Không có thay đổi nào để lưu');
      setProductModalOpen(false);
      return;
    }

    setProductSaving(true);
    setProductModalErr(null);
    try {
      if (editingProduct) {
        const res = await api.put(`/inventory/products/${encodeURIComponent(editingProduct.maSP)}`, {
          tenSP: cleanName,
          loaiSP: values.loaiSP,
          giaBan: values.giaBan,
          version: editingProduct.version,
        });
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
        message.success(`Đã cập nhật sản phẩm ${editingProduct.maSP}`);
      } else {
        const res = await api.post('/inventory/products', {
          tenSP: cleanName,
          loaiSP: values.loaiSP,
          giaBan: values.giaBan,
        });
        if (res.latencyMs !== undefined) setLastLatencyMs(res.latencyMs);
        const newMaSP = res.data?.maSP;
        if (initOnCreate && newMaSP && user?.maCN) {
          try {
            await api.post('/inventory/stock', {
              maCN: user.maCN,
              maSP: newMaSP,
              soLuongTon: values.soLuongTon ?? 20,
              soLuongToiThieu: values.soLuongToiThieu ?? 5,
              soLuongToiDa: values.soLuongToiDa ?? 100,
              trangThai: 'Đang bán',
            });
            message.success(`Đã tạo sản phẩm ${newMaSP} và khởi tạo tồn kho tại ${user.maCN}`);
          } catch (stockErr) {
            message.warning(`Đã tạo sản phẩm ${newMaSP}, nhưng chưa khởi tạo tồn kho: ${stockErr?.message || 'Lỗi tồn kho'}`);
          }
        } else {
          message.success(`Đã tạo sản phẩm ${newMaSP}`);
        }
      }
      setProductModalOpen(false);
      await Promise.all([fetchProducts(), fetchStock()]);
    } catch (err) {
      setProductModalErr({
        message: err?.message || 'Không thể lưu thông tin sản phẩm',
        code: err?.data?.code,
      });
    } finally {
      setProductSaving(false);
    }
  };

  const stockColumns = [
    {
      title: 'Mã SP',
      dataIndex: 'maSP',
      key: 'maSP',
      width: 95,
      render: (v) => <Text strong>{v}</Text>,
    },
    {
      title: 'Sản phẩm',
      dataIndex: 'tenSP',
      key: 'tenSP',
      render: (v, r) => (
        <div>
          <Text strong>{v}</Text>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>{r.loaiSP}</Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Giá bán',
      dataIndex: 'giaBan',
      key: 'giaBan',
      width: 130,
      align: 'right',
      render: (v) => formatVnd(v),
    },
    {
      title: 'Tồn hiện tại',
      dataIndex: 'soLuongTon',
      key: 'soLuongTon',
      width: 145,
      render: (v, r) => {
        if (r.trangThai === 'Đang bán' && v === 0) {
          return (
            <Space size={4}>
              <Text strong type="danger">{v}</Text>
              <Tag color="error">Hết hàng</Tag>
            </Space>
          );
        }
        if (r.sapHetHang) {
          return (
            <Space size={4}>
              <Text strong style={{ color: '#d46b08' }}>{v}</Text>
              <Tag color="warning" icon={<ExclamationCircleOutlined />}>Tồn thấp</Tag>
            </Space>
          );
        }
        return <Text strong>{v}</Text>;
      },
    },
    {
      title: 'Ngưỡng Min / Max',
      key: 'bounds',
      width: 135,
      render: (_, r) => `${r.soLuongToiThieu} / ${r.soLuongToiDa}`,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      width: 115,
      render: (v) => <Tag color={v === 'Đang bán' ? 'success' : 'default'}>{v}</Tag>,
    },
    {
      title: 'Cập nhật lúc',
      dataIndex: 'thoiDiemCapNhat',
      key: 'thoiDiemCapNhat',
      width: 155,
      render: (v) => formatDateTime(v),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 120,
      fixed: 'right',
      render: (_, r) => (
        <Button size="small" icon={<EditOutlined />} onClick={() => openEditStock(r)}>
          Điều chỉnh
        </Button>
      ),
    },
  ];

  const productColumns = [
    {
      title: 'Mã SP',
      dataIndex: 'maSP',
      key: 'maSP',
      width: 100,
      render: (v) => <Text strong>{v}</Text>,
    },
    { title: 'Tên sản phẩm', dataIndex: 'tenSP', key: 'tenSP' },
    {
      title: 'Loại sản phẩm',
      dataIndex: 'loaiSP',
      key: 'loaiSP',
      width: 180,
      render: (v) => <Tag color="blue">{v}</Tag>,
    },
    {
      title: 'Giá bán niêm yết',
      dataIndex: 'giaBan',
      key: 'giaBan',
      width: 150,
      align: 'right',
      render: (v) => <Text strong>{formatVnd(v)}</Text>,
    },
    ...(isManager
      ? [
          {
            title: 'Thao tác',
            key: 'actions',
            width: 110,
            render: (_, r) => (
              <Button size="small" icon={<EditOutlined />} onClick={() => openEditProductModal(r)}>
                Sửa
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <Space direction="vertical" size="large" style={{ display: 'flex' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Space align="center" wrap>
            <Title level={3} style={{ margin: 0 }}>Danh mục Sản phẩm &amp; Tồn kho (SCR-61)</Title>
            {user?.maCN && <Tag color="blue">Chi nhánh: {user.maCN}</Tag>}
            {lastLatencyMs !== null && (
              <Tag icon={<ThunderboltOutlined />} color="green">
                API latency: {lastLatencyMs} ms
              </Tag>
            )}
          </Space>
          <div style={{ marginTop: 4 }}>
            <Text type="secondary">
              F26 &amp; F39 · Quản lý danh mục sản phẩm toàn chuỗi và theo dõi, điều chỉnh tồn kho tại chi nhánh.
            </Text>
          </div>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              fetchStock();
              fetchProducts();
            }}
          >
            Làm mới
          </Button>
          {isManager && (
            <Button type="primary" icon={<PlusOutlined />} onClick={openCreateProductModal}>
              Thêm sản phẩm
            </Button>
          )}
        </Space>
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Mặt hàng tại CN" value={stockSummary.tongMatHang} prefix={<InboxOutlined />} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Đang bán" value={stockSummary.dangBan} valueStyle={{ color: '#389e0d' }} prefix={<ShopOutlined />} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Cảnh báo tồn thấp (≤ Min)"
              value={stockSummary.sapHetHang}
              valueStyle={{ color: stockSummary.sapHetHang > 0 ? '#d46b08' : undefined }}
              prefix={<ExclamationCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Hết hàng (Tồn = 0)"
              value={stockSummary.hetHang}
              valueStyle={{ color: stockSummary.hetHang > 0 ? '#cf1322' : undefined }}
            />
          </Card>
        </Col>
      </Row>

      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'stock',
            label: `Tồn kho chi nhánh ${user?.maCN || ''} (${stockTotal})`,
            children: (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                <Card size="small">
                  <Space wrap style={{ width: '100%', justifyContent: 'space-between' }}>
                    <Space wrap>
                      <Input
                        allowClear
                        placeholder="Mã SP hoặc tên sản phẩm"
                        value={stockFilters.q}
                        onChange={(e) => setStockFilters((p) => ({ ...p, q: e.target.value }))}
                        onPressEnter={() => {
                          setStockPage(1);
                          setAppliedStockFilters({ ...stockFilters });
                        }}
                        style={{ width: 220 }}
                      />
                      <Select
                        allowClear
                        placeholder="Loại sản phẩm"
                        value={stockFilters.loaiSP}
                        onChange={(val) => setStockFilters((p) => ({ ...p, loaiSP: val }))}
                        options={PRODUCT_TYPES.map((t) => ({ value: t, label: t }))}
                        style={{ width: 175 }}
                      />
                      <Select
                        allowClear
                        placeholder="Trạng thái"
                        value={stockFilters.trangThai}
                        onChange={(val) => setStockFilters((p) => ({ ...p, trangThai: val }))}
                        options={STOCK_STATUSES.map((s) => ({ value: s, label: s }))}
                        style={{ width: 140 }}
                      />
                      <Space size={6}>
                        <Switch
                          checked={stockFilters.lowStockOnly}
                          onChange={(checked) => {
                            const next = { ...stockFilters, lowStockOnly: checked };
                            setStockFilters(next);
                            setStockPage(1);
                            setAppliedStockFilters(next);
                          }}
                        />
                        <Text>Chỉ xem tồn thấp</Text>
                      </Space>
                      <Button
                        type="primary"
                        icon={<SearchOutlined />}
                        onClick={() => {
                          setStockPage(1);
                          setAppliedStockFilters({ ...stockFilters });
                        }}
                      >
                        Lọc
                      </Button>
                    </Space>
                    <Button icon={<PlusOutlined />} onClick={openInitStockModal}>
                      Nhập SP từ danh mục vào kho
                    </Button>
                  </Space>
                </Card>

                {stockError && <Alert type="error" showIcon message={stockError} />}

                <Card>
                  <Table
                    rowKey={(r) => `${r.maCN}-${r.maSP}`}
                    columns={stockColumns}
                    dataSource={stockItems}
                    loading={stockLoading}
                    scroll={{ x: 980 }}
                    locale={{ emptyText: <Empty description="Không có mặt hàng phù hợp trong kho chi nhánh" /> }}
                    pagination={{
                      current: stockPage,
                      pageSize: stockSize,
                      total: stockTotal,
                      showSizeChanger: true,
                      pageSizeOptions: [10, 15, 30, 50],
                      showTotal: (cnt) => `${cnt} mặt hàng`,
                      onChange: (nextPage, nextSize) => {
                        setStockPage(nextSize !== stockSize ? 1 : nextPage);
                        setStockSize(nextSize);
                      },
                    }}
                  />
                </Card>
              </Space>
            ),
          },
          {
            key: 'products',
            label: `Danh mục Sản phẩm (${productsTotal})`,
            children: (
              <Space direction="vertical" size="middle" style={{ display: 'flex' }}>
                {!isManager && (
                  <Alert
                    type="info"
                    showIcon
                    message="Nhân viên bán hàng được xem danh mục sản phẩm và điều chỉnh tồn kho chi nhánh. Chỉ Quản lý chi nhánh được thêm mới hoặc sửa thông tin sản phẩm trong danh mục."
                  />
                )}
                <Card size="small">
                  <Space wrap>
                    <Input
                      allowClear
                      placeholder="Tìm mã SP hoặc tên SP"
                      value={productFilters.q}
                      onChange={(e) => setProductFilters((p) => ({ ...p, q: e.target.value }))}
                      onPressEnter={() => setAppliedProductFilters({ ...productFilters })}
                      style={{ width: 240 }}
                    />
                    <Select
                      allowClear
                      placeholder="Loại sản phẩm"
                      value={productFilters.loaiSP}
                      onChange={(val) => setProductFilters((p) => ({ ...p, loaiSP: val }))}
                      options={PRODUCT_TYPES.map((t) => ({ value: t, label: t }))}
                      style={{ width: 190 }}
                    />
                    <Button
                      type="primary"
                      icon={<SearchOutlined />}
                      onClick={() => setAppliedProductFilters({ ...productFilters })}
                    >
                      Tìm sản phẩm
                    </Button>
                  </Space>
                </Card>

                {productsError && <Alert type="error" showIcon message={productsError} />}

                <Card>
                  <Table
                    rowKey="maSP"
                    columns={productColumns}
                    dataSource={products}
                    loading={productsLoading}
                    scroll={{ x: 680 }}
                    pagination={{ pageSize: 15, showTotal: (c) => `${c} sản phẩm` }}
                    locale={{ emptyText: <Empty description="Không tìm thấy sản phẩm nào" /> }}
                  />
                </Card>
              </Space>
            ),
          },
        ]}
      />

      {/* Modal F39: Điều chỉnh tồn kho & ngưỡng */}
      <Modal
        open={Boolean(editStockTarget)}
        title={editStockTarget ? `Điều chỉnh tồn kho · ${editStockTarget.maSP} — ${editStockTarget.tenSP}` : ''}
        onCancel={() => !stockSaving && setEditStockTarget(null)}
        closable={!stockSaving}
        maskClosable={!stockSaving}
        cancelButtonProps={{ disabled: stockSaving }}
        onOk={() => stockForm.submit()}
        okText="Lưu tồn kho"
        cancelText="Hủy"
        confirmLoading={stockSaving}
      >
        {stockModalErr && (
          <Alert
            type="error"
            showIcon
            message={stockModalErr.message}
            action={stockModalErr.code === 'VERSION_CONFLICT' && (
              <Button size="small" onClick={handleReloadAfterStockConflict}>
                Bỏ sửa và tải lại
              </Button>
            )}
            style={{ marginBottom: 12 }}
          />
        )}
        <Form form={stockForm} layout="vertical" onFinish={handleSaveStock} disabled={stockSaving}>
          <Form.Item
            label="Số lượng tồn hiện tại"
            name="soLuongTon"
            rules={[{ type: 'integer', required: true, min: 0, message: 'Phải là số nguyên >= 0' }]}
          >
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item
                label="Ngưỡng tối thiểu (cảnh báo)"
                name="soLuongToiThieu"
                rules={[{ type: 'integer', required: true, min: 0, message: 'Số nguyên >= 0' }]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="Sức chứa tối đa"
                name="soLuongToiDa"
                dependencies={['soLuongToiThieu', 'soLuongTon']}
                rules={[
                  { type: 'integer', required: true, min: 1, message: 'Số nguyên >= 1' },
                  ({ getFieldValue }) => ({
                    validator(_, val) {
                      const min = getFieldValue('soLuongToiThieu') ?? 0;
                      const ton = getFieldValue('soLuongTon') ?? 0;
                      if (val === undefined || val === null) return Promise.resolve();
                      if (val < min) return Promise.reject(new Error('Phải >= ngưỡng tối thiểu'));
                      if (val < ton) return Promise.reject(new Error('Phải >= số lượng tồn'));
                      return Promise.resolve();
                    },
                  }),
                ]}
              >
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label="Trạng thái bán tại chi nhánh" name="trangThai" rules={[{ required: true }]}>
            <Select options={STOCK_STATUSES.map((s) => ({ value: s, label: s }))} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Modal F39: Thêm sản phẩm danh mục vào tồn kho CN */}
      <Modal
        open={initStockOpen}
        title={`Khởi tạo tồn kho tại ${user?.maCN || ''}`}
        onCancel={() => !initStockSaving && setInitStockOpen(false)}
        onOk={() => initStockForm.submit()}
        okText="Thêm vào kho CN"
        cancelText="Hủy"
        confirmLoading={initStockSaving}
      >
        {initStockErr && <Alert type="error" showIcon message={initStockErr} style={{ marginBottom: 12 }} />}
        <Form form={initStockForm} layout="vertical" onFinish={handleInitStock}>
          <Form.Item
            label="Chọn sản phẩm từ danh mục"
            name="maSP"
            rules={[{ required: true, message: 'Vui lòng chọn sản phẩm' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn mã hoặc tên sản phẩm"
              options={products.map((p) => ({
                value: p.maSP,
                label: `${p.maSP} — ${p.tenSP} (${formatVnd(p.giaBan)})${stockCodeSet.has(p.maSP) ? ' [Đã có trong trang hiện tại]' : ''}`,
              }))}
            />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item
                label="Số lượng tồn"
                name="soLuongTon"
                rules={[{ type: 'integer', required: true, min: 0, message: '>= 0' }]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label="Tối thiểu"
                name="soLuongToiThieu"
                rules={[{ type: 'integer', required: true, min: 0, message: '>= 0' }]}
              >
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item
                label="Tối đa"
                name="soLuongToiDa"
                rules={[{ type: 'integer', required: true, min: 1, message: '>= 1' }]}
              >
                <InputNumber min={1} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item label="Trạng thái" name="trangThai" rules={[{ required: true }]}>
            <Select options={STOCK_STATUSES.map((s) => ({ value: s, label: s }))} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Modal F26: Tạo / Sửa sản phẩm (Quản lý chi nhánh) */}
      <Modal
        open={productModalOpen}
        title={editingProduct ? `Cập nhật sản phẩm · ${editingProduct.maSP}` : 'Thêm sản phẩm mới vào danh mục'}
        onCancel={() => !productSaving && setProductModalOpen(false)}
        closable={!productSaving}
        maskClosable={!productSaving}
        cancelButtonProps={{ disabled: productSaving }}
        onOk={() => productForm.submit()}
        okText={editingProduct ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
        cancelText="Hủy"
        confirmLoading={productSaving}
      >
        {productModalErr && (
          <Alert
            type="error"
            showIcon
            message={productModalErr.message}
            action={productModalErr.code === 'VERSION_CONFLICT' && (
              <Button size="small" onClick={handleReloadAfterProductConflict}>
                Bỏ sửa và tải lại
              </Button>
            )}
            style={{ marginBottom: 12 }}
          />
        )}
        <Form form={productForm} layout="vertical" onFinish={handleSaveProduct} disabled={productSaving}>
          <Form.Item
            label="Tên sản phẩm"
            name="tenSP"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tên sản phẩm' },
              { max: 100, message: 'Tối đa 100 ký tự' },
            ]}
          >
            <Input maxLength={100} placeholder="Ví dụ: Whey Isolate Test 12345" />
          </Form.Item>
          <Form.Item label="Loại sản phẩm" name="loaiSP" rules={[{ required: true, message: 'Chọn loại sản phẩm' }]}>
            <Select options={PRODUCT_TYPES.map((t) => ({ value: t, label: t }))} />
          </Form.Item>
          <Form.Item
            label="Giá bán niêm yết (VNĐ)"
            name="giaBan"
            rules={[{ type: 'integer', required: true, min: 1, message: 'Giá bán phải là số nguyên > 0' }]}
          >
            <InputNumber
              min={1}
              style={{ width: '100%' }}
              formatter={(v) => (v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '')}
              parser={(v) => v?.replace(/,/g, '')}
            />
          </Form.Item>

          {!editingProduct && (
            <>
              <Form.Item style={{ marginBottom: 12 }}>
                <Space>
                  <Switch checked={initOnCreate} onChange={setInitOnCreate} />
                  <Text>Khởi tạo ngay tồn kho tại chi nhánh {user?.maCN}</Text>
                </Space>
              </Form.Item>
              {initOnCreate && (
                <Row gutter={12}>
                  <Col span={8}>
                    <Form.Item label="Tồn ban đầu" name="soLuongTon" rules={[{ type: 'integer', required: true, min: 0 }]}>
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item label="Tối thiểu" name="soLuongToiThieu" rules={[{ type: 'integer', required: true, min: 0 }]}>
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                  <Col span={8}>
                    <Form.Item label="Tối đa" name="soLuongToiDa" rules={[{ type: 'integer', required: true, min: 1 }]}>
                      <InputNumber min={1} style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </Row>
              )}
            </>
          )}
        </Form>
      </Modal>
    </Space>
  );
}
