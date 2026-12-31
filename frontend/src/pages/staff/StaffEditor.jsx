import { formatVnd } from '../../utils/displayFormat';
import { useState } from 'react';
import { Alert, Button, Drawer, Form, Input, InputNumber, Modal, Select, Space } from 'antd';
import api from '../../services/api';
import { ROLE } from '../../constants/roles';

const required = { required: true, whitespace: true, message: 'Vui lòng nhập thông tin.' };
const roles = [ROLE.TRAINER, ROLE.RECEPTIONIST, ROLE.SALES];
const amountField = (name, label, min) => (
  <Form.Item
    name={name}
    label={label}
    rules={[
      {
        required: true,
        type: 'integer',
        min,
        max: 999999999999999,
        message: 'Nhập số nguyên từ ' + min + ' đến 15 chữ số.',
      },
    ]}
  >
    <InputNumber
      style={{ width: '100%' }}
      min={min}
      placeholder="VND"
      formatter={(value) => String(value ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
      parser={(value) => value.replace(/\s/g, '')}
    />
  </Form.Item>
);

export default function StaffEditor({ person, onClose, onReload, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const conflict = error?.data?.code === 'VERSION_CONFLICT';
  const close = conflict ? onReload : onClose;
  const [modal, holder] = Modal.useModal();
  const role = Form.useWatch('chucVu', form) ?? person?.chucVu;
  const manager = role === ROLE.BRANCH_MANAGER;

  async function submit(values) {
    if (saving || conflict) return;
    const { confirm, ...body } = values;
    setSaving(true);
    setError(null);
    try {
      if (person) {
        const changes = [
          ['luongCoBan', 'Lương cơ bản'],
          ['donGiaHoaHong', 'Đơn giá hoa hồng'],
        ].filter(([key]) => key in body && body[key] !== person[key]);
        if (
          changes.length &&
          !(await modal.confirm({
            title: 'Xác nhận thay đổi thông tin lương',
            content: (
              <>
                {changes.map(([key, label]) => (
                  <p key={key}>
                    {label} · <strong>{formatVnd(person[key])}</strong> →{' '}
                    <strong>{formatVnd(body[key])}</strong>
                  </p>
                ))}
                <p style={{ marginTop: 12 }}>
                  Mức mới áp dụng khi lập mới hoặc lập lại bảng lương chưa duyệt, kể cả kỳ trước. Bảng lương
                  đã duyệt được giữ nguyên.
                </p>
              </>
            ),
            okText: 'Xác nhận cập nhật',
            cancelText: 'Hủy',
          }))
        )
          return;
        await api.put('/staff/' + person.maNV, { ...body, version: person.version });
      } else {
        await api.post('/staff', body);
      }
      onSaved(person ? 'Đã cập nhật hồ sơ.' : 'Đã tạo nhân viên và tài khoản.');
    } catch (err) {
      setError(err ?? {});
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open
      width={490}
      title={person ? 'Chỉnh sửa hồ sơ · ' + person.maNV : 'Thêm nhân viên'}
      onClose={() => !saving && close()}
      closable={!saving}
      maskClosable={!saving}
      extra={
        <Space>
          <Button onClick={close} disabled={saving}>
            Hủy
          </Button>
          <Button type="primary" loading={saving} disabled={conflict} onClick={() => form.submit()}>
            Lưu
          </Button>
        </Space>
      }
    >
      {holder}
      <Form
        layout="vertical"
        form={form}
        onFinish={submit}
        disabled={saving}
        initialValues={person || { donGiaHoaHong: 100000 }}
      >
        <Form.Item name="hoTen" label="Họ tên" rules={[required]}>
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item
          name="sdt"
          label="Số điện thoại"
          rules={[required, { pattern: /^0\d{9}$/, message: 'Nhập 10 số bắt đầu bằng 0.' }]}
        >
          <Input inputMode="tel" maxLength={10} />
        </Form.Item>
        {!person && (
          <Form.Item name="chucVu" label="Chức vụ" rules={[required]}>
            <Select placeholder="Chọn chức vụ" options={roles.map((value) => ({ value, label: value }))} />
          </Form.Item>
        )}
        {!manager && amountField('luongCoBan', 'Lương cơ bản (đ/tháng)', 0)}
        {role === ROLE.TRAINER && (
          <>
            <Form.Item name="chungChi" label="Chứng chỉ">
              <Input maxLength={200} />
            </Form.Item>
            <Form.Item name="chuyenMon" label="Chuyên môn">
              <Input maxLength={100} />
            </Form.Item>
            {amountField('donGiaHoaHong', 'Đơn giá hoa hồng (đ/buổi)', 1)}
          </>
        )}
        {!person && (
          <>
            <Form.Item
              name="tenDangNhap"
              label="Tên đăng nhập"
              rules={[
                required,
                {
                  pattern: /^[a-zA-Z0-9_.-]+$/,
                  message: 'Dùng chữ không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang.',
                },
              ]}
            >
              <Input maxLength={50} autoComplete="off" />
            </Form.Item>
            <Form.Item name="matKhau" label="Mật khẩu" rules={[required]}>
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="confirm"
              label="Xác nhận mật khẩu"
              dependencies={['matKhau']}
              rules={[
                required,
                {
                  validator: (_, v) =>
                    v === form.getFieldValue('matKhau')
                      ? Promise.resolve()
                      : Promise.reject(new Error('Mật khẩu chưa khớp.')),
                },
              ]}
            >
              <Input.Password autoComplete="new-password" />
            </Form.Item>
            <p>Nhân viên bắt đầu công tác hôm nay tại chi nhánh của bạn.</p>
          </>
        )}
        {error && (
          <Alert
            showIcon
            type="error"
            message={error.message || 'Không thể lưu hồ sơ.'}
            action={conflict && <Button onClick={onReload}>Bỏ sửa và tải lại</Button>}
          />
        )}
      </Form>
    </Drawer>
  );
}
