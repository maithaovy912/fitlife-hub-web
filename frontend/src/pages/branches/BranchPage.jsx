import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Result,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  message,
} from 'antd';
import {
  ClockCircleOutlined,
  EditOutlined,
  EnvironmentOutlined,
  PhoneOutlined,
  PlusOutlined,
  ReloadOutlined,
  ScanOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import './BranchPage.css';

const required = { required: true, whitespace: true, message: 'Vui lòng nhập thông tin.' };
const displayTime = (value) => (value.endsWith(':00') ? value.slice(0, 5) : value);
const fields = ['diaChi', 'sdt', 'gioMo', 'gioDong', 'sucChuaToiDa', 'tienIch'];

function BranchFields() {
  return (
    <>
      <Form.Item name="diaChi" label="Địa chỉ" rules={[required]}>
        <Input.TextArea autoSize={{ minRows: 2 }} maxLength={255} />
      </Form.Item>
      <div className="branch-pair">
        <Form.Item
          name="sdt"
          label="Hotline"
          rules={[required, { pattern: /^0\d{9}$/, message: 'Nhập 10 số, bắt đầu bằng 0.' }]}
        >
          <Input inputMode="tel" maxLength={10} />
        </Form.Item>
        <Form.Item
          name="sucChuaToiDa"
          label="Sức chứa tối đa (người)"
          rules={[
            { type: 'integer', required: true, min: 1, max: 2147483647, message: 'Nhập số nguyên dương.' },
          ]}
        >
          <InputNumber min={1} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="gioMo" label="Giờ mở cửa" rules={[required]}>
          <Input type="time" step={1} />
        </Form.Item>
        <Form.Item
          name="gioDong"
          label="Giờ đóng cửa"
          dependencies={['gioMo']}
          rules={[
            required,
            ({ getFieldValue }) => ({
              validator(_, value) {
                const start = getFieldValue('gioMo');
                return !start || !value || start.padEnd(8, ':00') < value.padEnd(8, ':00')
                  ? Promise.resolve()
                  : Promise.reject(new Error('Phải sau giờ mở cửa.'));
              },
            }),
          ]}
        >
          <Input type="time" step={1} />
        </Form.Item>
      </div>
      <Form.Item
        name="tienIch"
        label="Dịch vụ và tiện ích"
        extra="Nhấn Enter để thêm từng tiện ích, tối đa 50 ký tự mỗi mục."
        rules={[
          {
            validator(_, items = []) {
              const names = items.map((item) => item.trim().toLowerCase());
              if (names.some((name) => !name || name.length > 50))
                return Promise.reject(new Error('Tên tiện ích cần từ 1 đến 50 ký tự.'));
              if (new Set(names).size !== names.length)
                return Promise.reject(new Error('Tiện ích bị trùng.'));
              return Promise.resolve();
            },
          },
        ]}
      >
        <Select mode="tags" open={false} suffixIcon={null} placeholder="Nhập tên tiện ích" />
      </Form.Item>
    </>
  );
}

export default function BranchPage() {
  const { user } = useAuth();
  const path = '/branches/' + encodeURIComponent(user.maCN);
  const [branch, setBranch] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [notice, holder] = message.useMessage();

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setBranch(null);
    api
      .get(path, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setBranch(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err?.message || 'Không thể tải chi nhánh.');
      });
    return () => controller.abort();
  }, [path, refresh]);

  function reload() {
    setEditor(null);
    setRefresh((n) => n + 1);
  }

  function openEditor(title, gate) {
    setSaveError(null);
    setEditor({ title, gate });
  }

  async function save(values) {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const code = editor.gate?.maCua;
      const url = editor.gate ? path + '/gates' + (code ? '/' + encodeURIComponent(code) : '') : path;
      const method = editor.gate && !code ? 'post' : 'put';
      const result = await api[method](url, { ...values, version: branch.version });
      setBranch(result.data);
      setEditor(null);
      notice.success(result.message);
    } catch (err) {
      setSaveError({
        message: err?.message || 'Không thể lưu thay đổi.',
        code: err?.data?.code,
      });
    } finally {
      setSaving(false);
    }
  }

  if (error)
    return <Result status="warning" title={error} extra={<Button onClick={reload}>Thử lại</Button>} />;
  if (!branch) return <Skeleton active paragraph={{ rows: 9 }} />;

  const columns = [
    { title: 'Mã cửa', dataIndex: 'maCua', width: 130, render: (code) => <strong>{code}</strong> },
    { title: 'Tên thiết bị', dataIndex: 'tenThietBi' },
    {
      title: 'Thao tác',
      width: 125,
      align: 'right',
      render: (_, gate) => (
        <Button
          type="link"
          icon={<EditOutlined />}
          aria-label={'Đổi tên ' + gate.maCua}
          onClick={() => openEditor('Đổi tên thiết bị', gate)}
        >
          Đổi tên
        </Button>
      ),
    },
  ];
  const metrics = [
    [ClockCircleOutlined, 'Giờ hoạt động', displayTime(branch.gioMo) + ' – ' + displayTime(branch.gioDong)],
    [TeamOutlined, 'Sức chứa tối đa', branch.sucChuaToiDa.toLocaleString('vi-VN') + ' người'],
    [ScanOutlined, 'Cửa kiểm soát', branch.gates.length + ' thiết bị'],
  ];
  return (
    <section className="branch-page">
      {holder}
      <header className="branch-row">
        <div>
          <div className="branch-label">QUẢN LÝ CHI NHÁNH · {branch.maCN}</div>
          <Space wrap>
            <h1 className="page-title">{branch.tenCN}</h1>
            <Tag color={branch.trangThai === 'Đang hoạt động' ? 'success' : 'default'}>
              {branch.trangThai}
            </Tag>
          </Space>
        </div>
        <Space>
          <Button aria-label="Tải lại chi nhánh" icon={<ReloadOutlined />} onClick={reload} />
          <Button type="primary" icon={<EditOutlined />} onClick={() => openEditor('Chỉnh sửa chi nhánh')}>
            Chỉnh sửa
          </Button>
        </Space>
      </header>
      <div className="branch-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon />
            <div>
              {label}
              <strong>{value}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="branch-details">
        <section>
          <h2>Thông tin chi nhánh</h2>
          <p>
            <UserOutlined />
            {branch.tenQL} · {branch.maQL} (Quản lý)
          </p>
          <p>
            <PhoneOutlined />
            {branch.sdt}
          </p>
          <p>
            <EnvironmentOutlined />
            {branch.diaChi}
          </p>
        </section>
        <section>
          <h2>Dịch vụ và tiện ích</h2>
          <Space wrap size={[0, 8]}>
            {branch.tienIch.length
              ? branch.tienIch.map((item) => <Tag key={item}>{item}</Tag>)
              : 'Chưa có tiện ích'}
          </Space>
        </section>
      </div>
      <div className="branch-row">
        <h2>Cửa kiểm soát</h2>
        <Button icon={<PlusOutlined />} onClick={() => openEditor('Thêm cửa kiểm soát', {})}>
          Thêm cửa
        </Button>
      </div>
      <Table
        columns={columns}
        dataSource={branch.gates}
        pagination={false}
        rowKey="maCua"
        size="middle"
        scroll={{ x: 480 }}
        locale={{ emptyText: 'Chưa có cửa kiểm soát' }}
      />
      <Drawer
        open={Boolean(editor)}
        title={editor?.title}
        width={490}
        onClose={() => !saving && setEditor(null)}
        closable={!saving}
        maskClosable={!saving}
        extra={
          <Space>
            <Button disabled={saving} onClick={() => setEditor(null)}>
              Hủy
            </Button>
            <Button form="branch-edit" type="primary" htmlType="submit" loading={saving}>
              Lưu
            </Button>
          </Space>
        }
      >
        {editor && (
          <Form
            id="branch-edit"
            layout="vertical"
            onFinish={save}
            disabled={saving}
            initialValues={editor.gate || Object.fromEntries(fields.map((key) => [key, branch[key]]))}
          >
            {editor.gate ? (
              <>
                <p style={{ marginBottom: 20 }}>
                  {branch.tenCN} · {editor.gate.maCua || 'Mã cửa được tạo khi lưu'}
                </p>
                <Form.Item name="tenThietBi" label="Tên thiết bị" rules={[required]}>
                  <Input maxLength={100} placeholder="Ví dụ: Cổng vào khu tập" />
                </Form.Item>
              </>
            ) : (
              <BranchFields />
            )}
            {saveError && (
              <Alert
                showIcon
                type="error"
                message={saveError.message}
                action={
                  saveError.code === 'VERSION_CONFLICT' && (
                    <Button size="small" onClick={reload}>
                      Bỏ sửa và tải lại
                    </Button>
                  )
                }
              />
            )}
          </Form>
        )}
      </Drawer>
    </section>
  );
}
