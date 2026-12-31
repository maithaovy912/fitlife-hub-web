import { formatDate } from '../../utils/displayFormat';
import CalendarDateInput from '../../components/CalendarDateInput';
import { useEffect, useState } from 'react';
import { Alert, Button, Form, Modal, Select, Table } from 'antd';
import api from '../../services/api';

export default function TransferModal({ person, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [options, setOptions] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setOptionsLoading(true);
    setOptionsError('');
    api
      .get('/staff/transfer-options', { signal })
      .then(({ data }) => {
        if (!signal.aborted)
          setOptions(data.map((c) => ({ value: c.maCN, label: c.maCN + ' · ' + c.tenCN })));
      })
      .catch((err) => {
        if (!signal.aborted) setOptionsError(err?.message || 'Không thể tải danh sách chi nhánh.');
      })
      .finally(() => {
        if (!signal.aborted) setOptionsLoading(false);
      });
    return () => controller.abort();
  }, [retry]);

  async function transfer(values) {
    if (saving || !options.length) return;
    setSaving(true);
    setSubmitError(null);
    try {
      const { data } = await api.post('/staff/' + person.maNV + '/transfer', values);
      onSaved(data);
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title="Điều chuyển nhân viên"
      okText="Xác nhận điều chuyển"
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{ disabled: !options.length }}
      confirmLoading={saving}
      onCancel={() => !saving && onClose()}
    >
      <p style={{ margin: '16px 0' }}>
        <strong>
          {person.hoTen} · {person.maNV}
        </strong>
        <br />
        {person.chucVu} tại {person.tenCN}
      </p>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ ngayBatDau: today }}
        onFinish={transfer}
        disabled={saving}
        onValuesChange={() => setSubmitError(null)}
      >
        {optionsError && (
          <Alert
            type="error"
            showIcon
            message={optionsError}
            action={<Button onClick={() => setRetry((n) => n + 1)}>Thử lại</Button>}
          />
        )}
        <Form.Item
          name="maCNMoi"
          label="Chi nhánh mới"
          rules={[{ required: true, message: 'Chọn chi nhánh.' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            options={options}
            loading={optionsLoading}
            disabled={saving || !options.length}
            placeholder="Chọn chi nhánh đang hoạt động"
          />
        </Form.Item>
        <Form.Item
          name="ngayBatDau"
          label="Ngày bắt đầu công tác"
          rules={[
            { required: true, message: 'Chọn ngày bắt đầu.' },
            {
              validator: (_, v) =>
                !v || v >= today
                  ? Promise.resolve()
                  : Promise.reject(new Error('Không được chọn ngày trong quá khứ.')),
            },
          ]}
        >
          <CalendarDateInput min={today} />
        </Form.Item>
      </Form>
      <p>
        Đến ngày hiệu lực, nhân viên thuộc chi nhánh mới và cần đăng nhập lại. Chi nhánh cũ sẽ mất quyền xem
        hồ sơ.
      </p>
      {submitError && (
        <Alert
          type="warning"
          showIcon
          style={{ marginTop: 16 }}
          message={submitError.message || 'Không thể điều chuyển.'}
        />
      )}
      {submitError?.data?.maLoi === 50043 && (
        <Table
          size="small"
          rowKey="maLH"
          pagination={{ pageSize: 5 }}
          dataSource={submitError.data.lichCanXuLy}
          columns={[
            { title: 'Mã lịch', dataIndex: 'maLH' },
            {
              title: 'Ngày và giờ tập',
              dataIndex: 'ngayGioTap',
              render: (value) => formatDate(value) + ' · ' + value.slice(11, 16),
            },
          ]}
        />
      )}
    </Modal>
  );
}
