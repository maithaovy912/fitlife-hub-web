import { useEffect, useState } from 'react';
import { Alert, Form, Input, Modal, Select, Table } from 'antd';
import api from '../../services/api';

export default function TransferModal({ person, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [options, setOptions] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

  useEffect(() => {
    api.get('/staff/transfer-options').then(({ data }) => {
      setOptions(data.map(c => ({ value: c.maCN, label: c.maCN + ' · ' + c.tenCN })));
    }).catch(setError);
  }, []);

  async function transfer(values) {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.post('/staff/' + person.maNV + '/transfer', values);
      onSaved(data);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  return <Modal open title="Điều chuyển nhân viên" okText="Xác nhận điều chuyển" cancelText="Hủy"
    onOk={() => form.submit()} okButtonProps={{ disabled: !options?.length }}
    confirmLoading={saving} onCancel={() => !saving && onClose()}>
    <p style={{ margin: '16px 0' }}><strong>{person.hoTen} · {person.maNV}</strong><br />
      {person.chucVu} tại {person.tenCN}</p>
    <Form form={form} layout="vertical" initialValues={{ ngayBatDau: today }}
      onFinish={transfer} disabled={saving} onValuesChange={() => setError(null)}>
      <Form.Item name="maCNMoi" label="Chi nhánh mới" rules={[{ required: true, message: 'Chọn chi nhánh.' }]}>
        <Select showSearch optionFilterProp="label" options={options || []} loading={!options && !error}
          placeholder="Chọn chi nhánh đang hoạt động" />
      </Form.Item>
      <Form.Item name="ngayBatDau" label="Ngày bắt đầu công tác" rules={[
        { required: true, message: 'Chọn ngày bắt đầu.' },
        { validator: (_, v) => !v || v >= today ? Promise.resolve() : Promise.reject(new Error('Không được chọn ngày trong quá khứ.')) },
      ]}>
        <Input type="date" min={today} />
      </Form.Item>
    </Form>
    <p>Đến ngày hiệu lực, nhân viên thuộc chi nhánh mới và cần đăng nhập lại. Chi nhánh cũ sẽ mất quyền xem hồ sơ.</p>
    {error && <Alert type="warning" showIcon style={{ marginTop: 16 }} message={error.message || 'Không thể điều chuyển.'} />}
    {error?.data?.maLoi === 50043 && <Table size="small" rowKey="maLH" pagination={{ pageSize: 5 }}
      dataSource={error.data.lichCanXuLy} columns={[
        { title: 'Mã lịch', dataIndex: 'maLH' },
        { title: 'Ngày và giờ tập', dataIndex: 'ngayGioTap', render: value =>
          value.slice(0, 10).split('-').reverse().join('/') + ' · ' + value.slice(11, 16) },
      ]} />}
  </Modal>;
}
