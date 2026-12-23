import { useCallback, useEffect, useState } from 'react';
import {
  Alert, Button, Checkbox, Form, Input, Modal, Select, Space, Table, Tag, Typography,
} from 'antd';
import { ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import api from '../../services/api';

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
  return error?.message || fallback;
}

function formatDate(value) {
  if (!value) return '—';
  const date = String(value).slice(0, 10);
  const [year, month, day] = date.split('-');
  return year && month && day ? `${day}/${month}/${year}` : date;
}

export default function SubscriptionsPage() {
  const [filters, setFilters] = useState({ maHV: '', trangThai: undefined, sapHetHan: false });
  const [applied, setApplied] = useState(filters);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [packages, setPackages] = useState([]);
  const [action, setAction] = useState(null);
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async (targetPage = page, targetSize = size) => {
    setLoading(true);
    setError('');
    const params = { page: targetPage, size: targetSize };
    if (applied.maHV) params.maHV = applied.maHV;
    if (applied.trangThai) params.trangThai = applied.trangThai;
    if (applied.sapHetHan) params.sapHetHan = true;
    try {
      const response = await api.get('/subscriptions', { params });
      setItems(response.data.items || []);
      setTotal(response.data.total || 0);
    } catch (err) {
      setError(errorText(err, 'Không thể tải danh sách đăng ký gói.'));
    } finally {
      setLoading(false);
    }
  }, [applied, page, size]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.get('/packages').then(response => setPackages(response.data || [])).catch(() => {});
  }, []);

  function search() {
    setPage(1);
    setApplied({ ...filters });
  }

  function openAction(mode, record) {
    setActionError('');
    setAction({ mode, record });
    form.resetFields();
    form.setFieldsValue({
      maHV: record?.maHV,
      maHD: record?.maHD,
    });
  }

  async function submitAction(values) {
    setSaving(true);
    setActionError('');
    const endpoint = action.mode === 'activate'
      ? '/subscriptions/activate'
      : '/subscriptions/renew';
    const payload = action.mode === 'activate'
      ? { maHD: values.maHD, maGoi: values.maGoi }
      : { maHV: values.maHV, maHD: values.maHD, maGoi: values.maGoi };
    try {
      await api.post(endpoint, payload);
      setAction(null);
      load();
    } catch (err) {
      const text = errorText(err, 'Không thể thực hiện giao dịch.');
      if (err?.status === 403 || /51040|chi nhánh|branch/i.test(text)) {
        setActionError(`403 - Lệch chi nhánh (51040): ${text}`);
      } else if (err?.status === 404 || /51041|không tìm thấy/i.test(text)) {
        setActionError(`404 - Không tìm thấy (51041): ${text}`);
      } else {
        setActionError(text);
      }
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
      <Tag color={STATUS_COLOR[value]}>{value}</Tag>
    ) },
    { title: '', width: 180, render: (_, record) => (
      <Space>
        <Button size="small" onClick={() => openAction('activate', record)}>Kích hoạt</Button>
        <Button size="small" onClick={() => openAction('renew', record)}>Gia hạn</Button>
      </Space>
    ) },
  ];

  return (
    <div>
      <Title level={3}>Tra cứu đăng ký gói (SCR-32)</Title>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input
          allowClear placeholder="Mã hội viên" style={{ width: 150 }}
          value={filters.maHV} onChange={event => setFilters(value => ({ ...value, maHV: event.target.value }))}
        />
        <Select
          allowClear placeholder="Trạng thái" style={{ width: 180 }}
          options={STATUSES.map(value => ({ value, label: value }))}
          value={filters.trangThai} onChange={value => setFilters(current => ({ ...current, trangThai: value }))}
        />
        <Checkbox
          checked={filters.sapHetHan}
          onChange={event => setFilters(value => ({ ...value, sapHetHan: event.target.checked }))}
        >Sắp hết hạn</Checkbox>
        <Button type="primary" icon={<SearchOutlined />} onClick={search}>Tra cứu</Button>
        <Button icon={<ReloadOutlined />} onClick={() => load(page, size)}>Tải lại</Button>
      </Space>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      <Table
        rowKey={record => `${record.maHD}-${record.stt}`}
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
            load(nextPage, nextSize);
          },
        }}
      />

      <Modal
        open={!!action}
        title={action?.mode === 'activate' ? 'Kích hoạt gói' : 'Gia hạn gói'}
        onCancel={() => setAction(null)} footer={null} destroyOnClose
      >
        {actionError && <Alert type="error" showIcon message={actionError} style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={submitAction}>
          {action?.mode === 'renew' && (
            <Form.Item name="maHV" label="Mã hội viên" rules={[{ required: true, message: 'Vui lòng nhập mã hội viên.' }]}>
              <Input />
            </Form.Item>
          )}
          <Form.Item name="maHD" label="Mã hóa đơn" rules={[{ required: true, message: 'Vui lòng nhập mã hóa đơn.' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="maGoi" label="Gói dịch vụ" rules={[{ required: true, message: 'Vui lòng chọn gói.' }]}>
            <Select
              showSearch optionFilterProp="label"
              options={packages.map(item => ({ value: item.maGoi, label: `${item.maGoi} - ${item.tenGoi}` }))}
            />
          </Form.Item>
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={() => setAction(null)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              {action?.mode === 'activate' ? 'Kích hoạt' : 'Gia hạn'}
            </Button>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
