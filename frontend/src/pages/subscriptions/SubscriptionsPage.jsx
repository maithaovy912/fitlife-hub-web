import { formatDate, formatVnd } from '../../utils/displayFormat';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Pagination,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import api, { getErrorMessage } from '../../services/api';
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

export default function SubscriptionsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ maHV: '', trangThai: undefined });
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
  const [action, setAction] = useState(null);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoices, setInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);
  const [invoicesError, setInvoicesError] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [searched, setSearched] = useState(false);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceTotal, setInvoiceTotal] = useState(0);
  const invoicesRequest = useRef(null);
  const [form] = Form.useForm();
  const selectedId = Form.useWatch('maHD', form);
  const renew = !!action?.maHV;
  const invoiceSize = 20;
  const requestId = useRef(0);
  const packagesRequestId = useRef(0);

  const load = useCallback(
    async (targetPage = page, targetSize = size, signal) => {
      const id = ++requestId.current;
      setLoading(true);
      setError('');
      const params = { page: targetPage, size: targetSize };
      if (applied.maHV) params.maHV = applied.maHV;
      if (applied.trangThai) params.trangThai = applied.trangThai;
      try {
        const response = await api.get('/subscriptions', { params, signal });
        if (id !== requestId.current) return;
        const data = response?.data || {};
        setItems(data.items || []);
        setTotal(data.total || 0);
      } catch (err) {
        if (err?.code === 'ERR_CANCELED') return;
        if (id === requestId.current) setError(getErrorMessage(err, 'Không thể tải danh sách đăng ký gói.'));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [applied, page, size],
  );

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
      if (id === packagesRequestId.current)
        setPackagesError(getErrorMessage(err, 'Không thể tải danh sách gói.'));
    } finally {
      if (id === packagesRequestId.current) setPackagesLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadPackages(controller.signal);
    return () => controller.abort();
  }, [loadPackages]);

  useEffect(() => () => invoicesRequest.current?.abort(), []);

  function resetInvoices() {
    invoicesRequest.current?.abort();
    form.resetFields(['maHD']);
    setInvoices([]);
    setSearched(false);
    setInvoiceTotal(0);
    setInvoicesError('');
    setInvoicesLoading(false);
    setActionError('');
  }

  async function loadInvoices(target, keyword, nextPage = 1) {
    resetInvoices();
    const controller = new AbortController();
    invoicesRequest.current = controller;
    setInvoicesLoading(true);
    setInvoicePage(nextPage);
    const params = { trangThai: 'Chờ thanh toán', page: nextPage, size: invoiceSize, maCN: user.maCN };
    if (target.maHV) params.maHV = target.maHV;
    if (keyword.trim()) params.maHD = keyword.trim();
    try {
      const { data } = await api.get('/invoices', { params, signal: controller.signal });
      if (controller.signal.aborted) return;
      setInvoices(
        data.items.filter(
          (row) =>
            row.trangThai === 'Chờ thanh toán' &&
            row.maCN === user.maCN &&
            (!target.maHV || row.maHV === target.maHV),
        ),
      );
      setInvoiceTotal(data.total);
      setSearched(true);
    } catch (err) {
      if (!controller.signal.aborted) setInvoicesError(getErrorMessage(err, 'Không tải được hóa đơn.'));
    } finally {
      if (!controller.signal.aborted) setInvoicesLoading(false);
    }
  }

  function search() {
    setPage(1);
    setApplied({ ...filters, maHV: filters.maHV.trim() });
  }

  function openAction(record = {}) {
    setAction(record);
    form.resetFields();
    setInvoiceSearch('');
    loadInvoices(record, '');
  }

  function closeAction() {
    if (saving) return;
    resetInvoices();
    setAction(null);
  }

  function renewAllowed(record) {
    return record.trangThai !== 'Chờ kích hoạt' && record.trangThai !== 'Đã hủy' && record.loaiGoi !== 'Spa';
  }

  const availablePackages = renew
    ? packages.filter((item) => item.loaiGoi !== 'Spa' && Number(item.thoiHan) > 0)
    : packages;
  const blocked =
    invoicesLoading ||
    !!invoicesError ||
    packagesLoading ||
    !!packagesError ||
    !availablePackages.length ||
    !invoices.some((row) => row.maHD === selectedId);

  async function submit({ maHD, maGoi }) {
    if (
      saving ||
      blocked ||
      !action ||
      maHD !== selectedId ||
      !availablePackages.some((item) => item.maGoi === maGoi)
    )
      return;
    setSaving(true);
    setActionError('');
    try {
      await api.post(renew ? '/subscriptions/renew' : '/subscriptions/activate', {
        maHD,
        maGoi,
        ...(renew && { maHV: action.maHV }),
      });
      setAction(null);
      message.success('Đã thêm gói vào hóa đơn ' + maHD + '. Gói sẽ được kích hoạt sau khi thanh toán.');
      load(page, size);
    } catch (err) {
      setActionError(getErrorMessage(err, 'Không thể thêm gói vào hóa đơn.'));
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
    {
      title: 'Ngày hết hạn',
      dataIndex: 'ngayHetHan',
      className: 'numeric-value',
      width: 120,
      render: formatDate,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      width: 130,
      render: (value) => (
        <Tag color={STATUSES.includes(value) ? STATUS_COLOR[value] : 'default'}>{value}</Tag>
      ),
    },
    {
      title: '',
      width: 210,
      render: (_, record) => (
        <Space>
          {record.trangThai === 'Chờ kích hoạt' && (
            <Link to={`/invoices?maHD=${encodeURIComponent(record.maHD || '')}`}>
              <Button size="small">Xem hóa đơn</Button>
            </Link>
          )}
          {renewAllowed(record) && (
            <Button size="small" onClick={() => openAction(record)}>
              Gia hạn
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Title className="page-title" level={1}>
        Tra cứu đăng ký gói
      </Title>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          allowClear
          placeholder="Mã hội viên"
          style={{ width: 150 }}
          value={filters.maHV}
          onChange={(event) => setFilters((value) => ({ ...value, maHV: event.target.value }))}
        />
        <Select
          allowClear
          placeholder="Trạng thái"
          style={{ width: 180 }}
          options={STATUSES.map((value) => ({ value, label: value }))}
          value={filters.trangThai}
          onChange={(value) => setFilters((current) => ({ ...current, trangThai: value }))}
        />
        <Button type="primary" icon={<SearchOutlined />} onClick={search}>
          Tra cứu
        </Button>
        <Button icon={<ReloadOutlined />} onClick={() => load(page, size)}>
          Tải lại
        </Button>
        <Button onClick={() => openAction()}>Thêm gói vào hóa đơn</Button>
      </Space>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      {packagesError && (
        <Alert
          type="error"
          showIcon
          action={
            <Button size="small" onClick={() => loadPackages()}>
              Thử lại
            </Button>
          }
          message={packagesError}
          style={{ marginBottom: 16 }}
        />
      )}
      <Table
        rowKey={(record) => `${record.maHD}-${record.stt}`}
        columns={columns}
        dataSource={items}
        loading={loading}
        scroll={{ x: 1200 }}
        pagination={{
          current: page,
          pageSize: size,
          total,
          showSizeChanger: true,
          onChange: (nextPage, nextSize) => {
            setPage(nextPage);
            setSize(nextSize);
          },
        }}
      />

      <Modal
        open={!!action}
        title={renew ? 'Gia hạn gói' : 'Thêm gói vào hóa đơn'}
        onCancel={closeAction}
        closable={!saving}
        maskClosable={!saving}
        footer={null}
        destroyOnClose
      >
        {renew && (
          <p style={{ marginBottom: 12 }}>
            Hội viên{' '}
            <strong>
              {action.maHV} · {action.hoTen}
            </strong>
          </p>
        )}
        <Space wrap style={{ marginBottom: 12 }}>
          <Input
            allowClear
            maxLength={15}
            placeholder="Tìm theo mã hóa đơn"
            value={invoiceSearch}
            disabled={saving}
            onChange={(event) => {
              const value = event.target.value;
              setInvoiceSearch(value);
              resetInvoices();
              if (!value.trim()) loadInvoices(action, '');
            }}
            onPressEnter={() => loadInvoices(action, invoiceSearch)}
          />
          <Button
            disabled={saving}
            loading={invoicesLoading}
            onClick={() => loadInvoices(action, invoiceSearch)}
          >
            Tìm
          </Button>
        </Space>
        {invoicesError && (
          <Alert
            type="error"
            showIcon
            message={invoicesError}
            action={
              <Button size="small" onClick={() => loadInvoices(action, invoiceSearch)}>
                Thử lại
              </Button>
            }
          />
        )}
        {packagesError && (
          <Alert
            type="error"
            showIcon
            message={packagesError}
            action={
              <Button size="small" onClick={() => loadPackages()}>
                Thử lại
              </Button>
            }
          />
        )}
        {!invoicesLoading && !invoicesError && !invoices.length && (
          <Alert
            type="info"
            showIcon
            message={
              invoiceSearch.trim()
                ? searched
                  ? 'Không tìm thấy hóa đơn chờ thanh toán phù hợp.'
                  : 'Bấm Tìm để tra cứu chính xác mã hóa đơn chờ thanh toán.'
                : 'Chưa có hóa đơn chờ thanh toán phù hợp. Vui lòng tạo hóa đơn tại POS.'
            }
          />
        )}
        <Form form={form} layout="vertical" onFinish={submit} disabled={saving} style={{ marginTop: 16 }}>
          <Form.Item
            name="maHD"
            label="Hóa đơn chờ thanh toán"
            rules={[{ required: true, message: 'Chọn hóa đơn.' }]}
          >
            <Select
              loading={invoicesLoading}
              disabled={saving || invoicesLoading || !invoices.length}
              placeholder="Chọn hóa đơn"
              options={invoices.map((row) => ({
                value: row.maHD,
                label: row.maHD + ' · ' + row.maHV + ' · ' + row.hoTen,
              }))}
            />
          </Form.Item>
          {invoiceTotal > invoiceSize && (
            <Pagination
              size="small"
              current={invoicePage}
              total={invoiceTotal}
              pageSize={invoiceSize}
              showSizeChanger={false}
              disabled={saving}
              onChange={(next) => loadInvoices(action, invoiceSearch, next)}
              style={{ marginBottom: 16 }}
            />
          )}
          <Form.Item
            name="maGoi"
            label={renew ? 'Gói gia hạn' : 'Gói dịch vụ'}
            rules={[{ required: true, message: 'Chọn gói dịch vụ.' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              loading={packagesLoading}
              options={availablePackages.map((item) => ({
                value: item.maGoi,
                label: item.maGoi + ' · ' + item.tenGoi + ' · ' + formatVnd(item.gia),
              }))}
            />
          </Form.Item>
          {actionError && <Alert type="error" showIcon message={actionError} />}
          <p style={{ margin: '12px 0' }}>
            Thao tác này thêm một dòng tính tiền. Gói được kích hoạt khi thanh toán.
          </p>
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={closeAction}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={saving} disabled={saving || blocked}>
              {renew ? 'Gia hạn' : 'Thêm vào hóa đơn'}
            </Button>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
