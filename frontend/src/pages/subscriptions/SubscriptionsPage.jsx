import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Button, Checkbox, Form, Input, Modal, Select, Space, Table, Tag, Typography, message,
} from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

const { Title } = Typography;
const STATUSES = ['Sắp hết hạn', 'Đang hiệu lực', 'Chờ kích hoạt', 'Hết hạn', 'Đã hủy'];
const STATUS_COLOR = {
  'Sắp hết hạn': 'orange',
  'Đang hiệu lực': 'green',
  'Chờ kích hoạt': 'gold',
  'Hết hạn': 'red',
  'Đã hủy': 'default',
};

function errorText(error, fallback) {
  return error?.message || error?.data?.message || fallback;
}

function formatDate(value) {
  if (!value) return '—';
  const date = String(value).slice(0, 10);
  const [year, month, day] = date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : date;
}

function normalizeList(response) {
  const data = response?.data;
  if (Array.isArray(data)) return { items: data, total: data.length };
  if (Array.isArray(data?.items)) return { items: data.items, total: data.total || data.items.length };
  if (Array.isArray(data?.data)) return { items: data.data, total: data.total || data.data.length };
  return { items: [], total: 0 };
}

export default function SubscriptionsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ maHV: '', trangThai: undefined, sapHetHan: false });
  const [applied, setApplied] = useState(filters);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [packages, setPackages] = useState([]);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [packagesError, setPackagesError] = useState('');
  const [renewAction, setRenewAction] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoicesError, setInvoicesError] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [form] = Form.useForm();
  const [addForm] = Form.useForm();
  const requestId = useRef(0);
  const packagesRequestId = useRef(0);

  const load = useCallback(async (targetPage = page, targetSize = size, signal) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    const params = { page: targetPage, size: targetSize };
    if (applied.maHV) params.maHV = applied.maHV;
    if (applied.trangThai) params.trangThai = applied.trangThai;
    if (applied.sapHetHan) params.sapHetHan = true;
    try {
      const response = await api.get('/subscriptions', { params, signal });
      if (id !== requestId.current) return;
      const data = response?.data || {};
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED') return;
      if (id === requestId.current) setError(errorText(err, 'Không thể tải danh sách đăng ký gói.'));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [applied, page, size]);

  useEffect(() => {
    const controller = new AbortController();
    load(page, size, controller.signal);
    return () => controller.abort();
  }, [load, page, size]);

  const loadPackages = useCallback(async (signal) => {
    const id = ++packagesRequestId.current;
    setPackagesLoading(true);
    setPackagesError('');
    try {
      const response = await api.get('/packages', { signal });
      if (id !== packagesRequestId.current) return;
      setPackages(response?.data || []);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED') return;
      if (id === packagesRequestId.current) setPackagesError(errorText(err, 'Không thể tải danh sách gói.'));
    } finally {
      if (id === packagesRequestId.current) setPackagesLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadPackages(controller.signal);
    return () => controller.abort();
  }, [loadPackages]);

  async function loadInvoices(maHV = null) {
    setInvoicesLoading(true);
    setInvoicesError('');
    const params = { trangThai: 'Chờ thanh toán', page: 1, size: 100 };
    if (user?.maCN) params.maCN = user.maCN;
    if (maHV) params.maHV = maHV;
    if (invoiceSearch.trim()) params.search = invoiceSearch.trim();
    try {
      const response = await api.get('/invoices', { params });
      const list = normalizeList(response);
      setInvoices(list.items);
    } catch (err) {
      setInvoicesError(errorText(err, 'Không thể tải hóa đơn chờ thanh toán.'));
    } finally {
      setInvoicesLoading(false);
    }
  }

  function search() {
    setPage(1);
    setApplied({ ...filters });
  }

  function openRenew(record) {
    setActionError('');
    setRenewAction(record);
    form.resetFields();
    form.setFieldsValue({ maHV: record.maHV });
    setInvoiceSearch('');
    loadInvoices(record.maHV);
  }

  function openAdd() {
    setActionError('');
    setAddOpen(true);
    addForm.resetFields();
    setInvoiceSearch('');
    loadInvoices();
  }

  function renewAllowed(record) {
    return record.trangThai !== 'Chờ kích hoạt'
      && record.trangThai !== 'Đã hủy'
      && record.loaiGoi !== 'Spa';
  }

  async function submitRenew(values) {
    setSaving(true);
    setActionError('');
    try {
      await api.post('/subscriptions/renew', {
        maHV: values.maHV,
        maHD: values.maHD,
        maGoi: values.maGoi,
      });
      setRenewAction(null);
      message.success('Gia hạn gói thành công. Giao dịch đang chờ thanh toán.');
      load(page, size);
    } catch (err) {
      setActionError(errorText(err, 'Không thể gia hạn gói.'));
    } finally {
      setSaving(false);
    }
  }

  async function submitAdd(values) {
    setSaving(true);
    setActionError('');
    try {
      await api.post('/subscriptions/activate', { maHD: values.maHD, maGoi: values.maGoi });
      setAddOpen(false);
      message.success('Đã thêm gói vào hóa đơn. Gói sẽ được kích hoạt sau khi thanh toán.');
      load(page, size);
    } catch (err) {
      setActionError(errorText(err, 'Không thể thêm gói vào hóa đơn.'));
    } finally {
      setSaving(false);
    }
  }

  const columns = [
    { title: 'Mã HV', dataIndex: 'maHV', width: 90 },
    { title: 'Hội viên', dataIndex: 'hoTen' },
    { title: 'Gói', dataIndex: 'tenGoi' },
    { title: 'Loại', dataIndex: 'loaiGoi', width: 90 },
    { title: 'Mã HĐ', dataIndex: 'maHD', width: 110 },
    { title: 'Ngày bắt đầu', dataIndex: 'ngayBatDau', width: 120, render: formatDate },
    { title: 'Ngày hết hạn', dataIndex: 'ngayHetHan', width: 120, render: formatDate },
    { title: 'Trạng thái', dataIndex: 'trangThai', width: 130, render: value => (
      <Tag color={STATUSES.includes(value) ? STATUS_COLOR[value] : 'default'}>{value}</Tag>
    ) },
    { title: '', width: 210, render: (_, record) => (
      <Space>
        {record.trangThai === 'Chờ kích hoạt' && (
          <Link to={`/invoices?maHD=${encodeURIComponent(record.maHD || '')}`}>
            <Button size="small">Xem hóa đơn</Button>
          </Link>
        )}
        {renewAllowed(record) && (
          <Button size="small" onClick={() => openRenew(record)}>Gia hạn</Button>
        )}
      </Space>
    ) },
  ];

  const invoiceOptions = invoices.map(invoice => ({
    value: invoice.maHD || invoice.MaHD,
    label: `${invoice.maHD || invoice.MaHD}${invoice.hoTen || invoice.HoTen ? ` - ${invoice.hoTen || invoice.HoTen}` : ''}`,
  }));
  const renewablePackages = packages.filter(item =>
    item.loaiGoi !== 'Spa' && Number(item.thoiHan) > 0);

  return (
    <div>
      <Title level={3}>Tra cứu đăng ký gói (SCR-32)</Title>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input allowClear placeholder="Mã hội viên" style={{ width: 150 }}
          value={filters.maHV} onChange={event => setFilters(value => ({ ...value, maHV: event.target.value }))} />
        <Select allowClear placeholder="Trạng thái" style={{ width: 180 }}
          options={STATUSES.map(value => ({ value, label: value }))}
          value={filters.trangThai} onChange={value => setFilters(current => ({ ...current, trangThai: value }))} />
        <Checkbox checked={filters.sapHetHan}
          onChange={event => setFilters(value => ({ ...value, sapHetHan: event.target.checked }))}>Sắp hết hạn</Checkbox>
        <Button type="primary" icon={<SearchOutlined />} onClick={search}>Tra cứu</Button>
        <Button icon={<ReloadOutlined />} onClick={() => load(page, size)}>Tải lại</Button>
        <Button onClick={openAdd}>Thêm gói vào hóa đơn</Button>
      </Space>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {packagesError && <Alert type="error" showIcon action={<Button size="small" onClick={() => loadPackages()}>Thử lại</Button>} message={packagesError} style={{ marginBottom: 16 }} />}
      <Table rowKey={record => `${record.maHD}-${record.stt}`}
        columns={columns} dataSource={items} loading={loading} scroll={{ x: 1200 }}
        pagination={{ current: page, pageSize: size, total, showSizeChanger: true,
          onChange: (nextPage, nextSize) => { setPage(nextPage); setSize(nextSize); } }} />

      <Modal open={addOpen} title="Thêm gói vào hóa đơn" onCancel={() => setAddOpen(false)}
        footer={null} destroyOnClose>
        {actionError && <Alert type="error" showIcon message={actionError} style={{ marginBottom: 16 }} />}
        <Space style={{ marginBottom: 12 }}>
          <Input allowClear placeholder="Tìm hóa đơn" value={invoiceSearch}
            onChange={event => setInvoiceSearch(event.target.value)} style={{ width: 220 }} />
          <Button onClick={() => loadInvoices()} loading={invoicesLoading}>Tìm</Button>
        </Space>
        {invoicesError && <Alert type="error" showIcon message={invoicesError} style={{ marginBottom: 16 }} />}
        {packagesLoading && <Alert type="info" showIcon message="Đang tải danh sách gói..." style={{ marginBottom: 16 }} />}
        <Form form={addForm} layout="vertical" onFinish={submitAdd}>
          <Form.Item name="maHD" label="Hóa đơn Chờ thanh toán" rules={[{ required: true, message: 'Vui lòng chọn hóa đơn.' }]}>
            <Select showSearch optionFilterProp="label" options={invoiceOptions} />
          </Form.Item>
          <Form.Item name="maGoi" label="Gói dịch vụ" rules={[{ required: true, message: 'Vui lòng chọn gói.' }]}>
            <Select showSearch optionFilterProp="label"
              options={packages.map(item => ({ value: item.maGoi, label: `${item.maGoi} - ${item.tenGoi}` }))} />
          </Form.Item>
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={() => setAddOpen(false)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={saving}
              disabled={packagesLoading || !packages.length}>Thêm vào hóa đơn</Button>
          </Space>
        </Form>
      </Modal>

      <Modal open={!!renewAction} title="Gia hạn gói" onCancel={() => setRenewAction(null)}
        footer={null} destroyOnClose>
        {actionError && <Alert type="error" showIcon message={actionError} style={{ marginBottom: 16 }} />}
        <Space style={{ marginBottom: 12 }}>
          <Input allowClear placeholder="Tìm hóa đơn" value={invoiceSearch}
            onChange={event => setInvoiceSearch(event.target.value)} style={{ width: 220 }} />
          <Button onClick={() => loadInvoices(renewAction?.maHV)} loading={invoicesLoading}>Tìm</Button>
        </Space>
        {invoicesError && <Alert type="error" showIcon message={invoicesError} style={{ marginBottom: 16 }} />}
        {!invoicesLoading && !invoices.length && (
          <Alert type="warning" showIcon message="Không có hóa đơn Chờ thanh toán của hội viên này. Tạo hóa đơn bên POS trước." style={{ marginBottom: 16 }} />
        )}
        {packagesLoading && <Alert type="info" showIcon message="Đang tải danh sách gói..." style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={submitRenew}>
          <Form.Item name="maHV" label="Mã hội viên">
            <Input readOnly />
          </Form.Item>
          <Form.Item name="maHD" label="Hóa đơn Chờ thanh toán" rules={[{ required: true, message: 'Vui lòng chọn hóa đơn.' }]}>
            <Select showSearch optionFilterProp="label" options={invoiceOptions} />
          </Form.Item>
          <Form.Item name="maGoi" label="Gói gia hạn" rules={[{ required: true, message: 'Vui lòng chọn gói.' }]}>
            <Select showSearch optionFilterProp="label"
              options={renewablePackages.map(item => ({ value: item.maGoi, label: `${item.maGoi} - ${item.tenGoi}` }))} />
          </Form.Item>
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={() => setRenewAction(null)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={saving}
              disabled={packagesLoading || !renewablePackages.length || !invoices.length}>Gia hạn</Button>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
