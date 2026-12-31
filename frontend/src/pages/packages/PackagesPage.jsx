import { formatVnd } from '../../utils/displayFormat';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Form, Input, InputNumber, Modal, Select, Space, Table, Typography } from 'antd';
import { EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE } from '../../constants/roles';

const { Title } = Typography;
const PACKAGE_TYPES = ['Gym', 'Yoga', 'GroupX', 'PT 1-1', 'Spa'];

export default function PackagesPage() {
  const { user } = useAuth();
  const isManager = user?.chucVu === ROLE.BRANCH_MANAGER;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loaiGoi, setLoaiGoi] = useState();
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = loaiGoi ? { loaiGoi } : {};
      const response = await api.get('/packages', { params });
      setItems(response.data || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể tải danh sách gói.'));
    } finally {
      setLoading(false);
    }
  }, [loaiGoi]);

  useEffect(() => {
    load();
  }, [load]);

  function openEditor(record) {
    setSaveError('');
    setEditor(record ? { mode: 'edit', record } : { mode: 'create' });
    form.resetFields();
    if (record) {
      form.setFieldsValue({
        tenGoi: record.tenGoi,
        loaiGoi: record.loaiGoi,
        thoiHan:
          record.loaiGoi === 'Spa'
            ? record.thoiHan === null
              ? '__none'
              : String(record.thoiHan ?? 0)
            : record.thoiHan,
        soBuoiPT: record.loaiGoi === 'PT 1-1' ? record.soBuoiPT : null,
        gia: record.gia,
      });
    } else {
      form.setFieldsValue({ loaiGoi: 'Gym', thoiHan: 3, soBuoiPT: null, gia: null });
    }
  }

  async function save(values) {
    setSaving(true);
    setSaveError('');
    const type = values.loaiGoi;
    const payload = {
      tenGoi: values.tenGoi,
      loaiGoi: type,
      thoiHan:
        type === 'Spa' ? (values.thoiHan === '__none' ? null : Number(values.thoiHan)) : values.thoiHan,
      soBuoiPT: type === 'PT 1-1' ? values.soBuoiPT : null,
      gia: values.gia,
    };
    try {
      if (editor.mode === 'edit')
        await api.put(`/packages/${encodeURIComponent(editor.record.maGoi)}`, payload);
      else await api.post('/packages', payload);
      setEditor(null);
      load();
    } catch (err) {
      setSaveError(getErrorMessage(err, 'Không thể lưu gói dịch vụ.'));
    } finally {
      setSaving(false);
    }
  }

  const type = Form.useWatch('loaiGoi', form);
  const columns = [
    { title: 'Mã gói', dataIndex: 'maGoi', width: 100 },
    { title: 'Tên gói', dataIndex: 'tenGoi' },
    { title: 'Loại', dataIndex: 'loaiGoi', width: 100 },
    {
      title: 'Thời hạn',
      dataIndex: 'thoiHan',
      className: 'numeric-value',
      width: 100,
      render: (v, record) =>
        record.loaiGoi === 'Spa' && (v === null || v === undefined || Number(v) === 0)
          ? 'Theo lượt'
          : v === null || v === undefined
            ? 'Không giới hạn'
            : `${v} tháng`,
    },
    {
      title: 'Số buổi PT',
      dataIndex: 'soBuoiPT',
      className: 'numeric-value',
      width: 110,
      render: (v) => v || '—',
    },
    { title: 'Giá', dataIndex: 'gia', className: 'numeric-value', width: 150, render: formatVnd },
    ...(isManager
      ? [
          {
            title: '',
            width: 70,
            render: (_, record) => (
              <Button icon={<EditOutlined />} onClick={() => openEditor(record)}>
                Sửa
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <Space wrap style={{ width: '100%', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title className="page-title" level={1} style={{ margin: 0 }}>
          Danh mục gói dịch vụ
        </Title>
        {isManager && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openEditor(null)}>
            Tạo gói
          </Button>
        )}
      </Space>
      <Space style={{ marginBottom: 16 }}>
        <Select
          allowClear
          placeholder="Lọc theo loại gói"
          style={{ width: 180 }}
          options={PACKAGE_TYPES.map((value) => ({ value, label: value }))}
          value={loaiGoi}
          onChange={setLoaiGoi}
        />
        <Button icon={<ReloadOutlined />} onClick={load}>
          Tải lại
        </Button>
      </Space>
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 16 }} />}
      <Table scroll={{ x: 840 }} rowKey="maGoi" columns={columns} dataSource={items} loading={loading} />

      <Modal
        open={!!editor}
        title={editor?.mode === 'edit' ? 'Sửa gói dịch vụ' : 'Tạo gói dịch vụ'}
        onCancel={() => setEditor(null)}
        destroyOnClose
        footer={null}
        width={620}
      >
        {saveError && <Alert type="error" showIcon message={saveError} style={{ marginBottom: 16 }} />}
        <Form form={form} layout="vertical" onFinish={save}>
          <Form.Item
            name="tenGoi"
            label="Tên gói"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tên gói.' },
              { max: 100, message: 'Tên gói tối đa 100 ký tự.' },
            ]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="loaiGoi" label="Loại gói" rules={[{ required: true }]}>
            <Select
              options={PACKAGE_TYPES.map((value) => ({ value, label: value }))}
              onChange={(value) => {
                form.setFieldValue('thoiHan', value === 'Spa' ? '__none' : 3);
                if (value !== 'PT 1-1') form.setFieldValue('soBuoiPT', null);
              }}
            />
          </Form.Item>
          {type === 'Spa' ? (
            <Form.Item
              name="thoiHan"
              label="Thời hạn"
              rules={[{ required: true, message: 'Vui lòng chọn thời hạn Spa.' }]}
            >
              <Select
                options={[
                  { value: '__none', label: 'Theo lượt' },
                  { value: '0', label: '0 tháng' },
                ]}
              />
            </Form.Item>
          ) : (
            <Form.Item
              name="thoiHan"
              label="Thời hạn (tháng)"
              rules={[{ required: true, message: 'Vui lòng chọn thời hạn.' }]}
            >
              <Select options={[3, 6, 12].map((value) => ({ value, label: `${value} tháng` }))} />
            </Form.Item>
          )}
          {type === 'PT 1-1' && (
            <Form.Item
              name="soBuoiPT"
              label="Số buổi PT"
              rules={[
                { required: true, message: 'Vui lòng nhập số buổi PT.' },
                { type: 'integer', min: 1, max: 32767, message: 'Số buổi PT phải từ 1 đến 32767.' },
              ]}
            >
              <InputNumber min={1} max={32767} style={{ width: '100%' }} />
            </Form.Item>
          )}
          <Form.Item
            name="gia"
            label="Giá"
            rules={[
              { required: true, message: 'Vui lòng nhập giá.' },
              { type: 'integer', min: 1, max: 999999999999999, message: 'Giá không hợp lệ.' },
            ]}
          >
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Space wrap style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={() => setEditor(null)}>Hủy</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              Lưu
            </Button>
          </Space>
        </Form>
      </Modal>
    </div>
  );
}
