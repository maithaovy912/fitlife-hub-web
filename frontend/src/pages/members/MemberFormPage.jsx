import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Select,
  Space,
  Spin,
  Typography,
  message,
} from 'antd';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import api from '../../services/api';

const { Title, Text } = Typography;

function isAtLeast12(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return false;

  const vnToday = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const currentDate = new Date(Date.UTC(
    vnToday.getUTCFullYear(),
    vnToday.getUTCMonth(),
    vnToday.getUTCDate()
  ));
  const eligibleYear = year + 12;
  const eligibleDay = month === 2 && day === 29 &&
    new Date(Date.UTC(eligibleYear, 1, 29)).getUTCMonth() !== 1 ? 28 : day;
  const eligibleDate = Date.UTC(eligibleYear, month - 1, eligibleDay);
  return eligibleDate <= currentDate.getTime();
}

export default function MemberFormPage() {
  const { id } = useParams();
  const isEditing = Boolean(id);
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const submittingRef = useRef(false);
  const [loadedMemberId, setLoadedMemberId] = useState(null);
  const loadingMember = isEditing && loadedMemberId !== id;
  const [submitting, setSubmitting] = useState(false);

  // Lỗi khi tải thông tin hội viên (GET)
  const [loadError, setLoadError] = useState('');

  // Lỗi khi lưu thông tin hội viên (POST/PUT)
  const [submitError, setSubmitError] = useState('');

  // Dùng để kích hoạt tải lại thông tin khi người dùng nhấn Thử lại
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;

    setLoadedMemberId(null);
    setLoadError('');

    api.get(`/members/${encodeURIComponent(id)}`)
      .then((response) => {
        if (!active) return;

        form.setFieldsValue({
          sdt: response.data?.sdt || '',
          email: response.data?.email || '',
          diaChi: response.data?.diaChi || '',
        });
        setLoadedMemberId(id);
      })
      .catch((requestError) => {
        if (active) {
          setLoadError(
            requestError?.message || 'Không thể tải hồ sơ hội viên'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [form, id, isEditing, loadAttempt]);

  const handleSubmit = async (values) => {
    if (submittingRef.current || loadingMember) return;

    submittingRef.current = true;
    setSubmitError('');
    setSubmitting(true);

    try {
      if (isEditing) {
        await api.put(`/members/${encodeURIComponent(id)}`, {
          sdt: values.sdt.trim(),
          email: values.email?.trim() || null,
          diaChi: values.diaChi?.trim() || null,
        });

        message.success('Cập nhật hồ sơ hội viên thành công');
        navigate(`/members/${encodeURIComponent(id)}`);
        return;
      }

      const response = await api.post('/members', {
        hoTen: values.hoTen.trim(),
        sdt: values.sdt.trim(),
        email: values.email?.trim() || null,
        cccd: values.cccd.trim(),
        gioiTinh: values.gioiTinh,
        ngaySinh: values.ngaySinh,
        diaChi: values.diaChi?.trim() || null,
      });

      message.success('Đăng ký hội viên thành công');
      navigate(`/members?q=${encodeURIComponent(response.data.maHV)}`);
    } catch (requestError) {
      setSubmitError(
        requestError?.message || 'Không thể lưu hồ sơ hội viên'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Space direction="vertical" size="large" style={{ display: 'flex', maxWidth: 880 }}>
      <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(isEditing ? `/members/${encodeURIComponent(id)}` : '/members')}>
        Quay lại
      </Button>
      <div>
        <Title level={3} style={{ marginBottom: 4 }}>
          {isEditing ? 'Cập nhật hồ sơ hội viên' : 'Đăng ký hội viên mới'}
        </Title>
        <Text type="secondary">
          {isEditing
            ? 'Chỉ có thể cập nhật số điện thoại, email và địa chỉ.'
            : 'Các thông tin hạng, điểm Loyalty và chi tiêu được quản lý bởi cơ sở dữ liệu.'}
        </Text>
      </div>

          {isEditing && loadError ? (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Alert
                type="error"
                showIcon
                message="Không thể tải hồ sơ hội viên"
                description={loadError}
              />
              <Button
                type="primary"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                Thử tải lại
              </Button>
            </Space>
          ) : (
            <Spin spinning={loadingMember}>
              <Card>
                {submitError && (
                  <Alert
                    type="error"
                    showIcon
                    message="Không thể lưu hồ sơ hội viên"
                    description={submitError}
                    closable
                    onClose={() => setSubmitError('')}
                    style={{ marginBottom: 16 }}
                  />
                )}
        {isEditing ? (
          <Form form={form} layout="vertical" disabled={loadingMember} onFinish={handleSubmit}>
            <Form.Item
              label="Số điện thoại"
              name="sdt"
              rules={[
                { required: true, message: 'Vui lòng nhập số điện thoại' },
                { pattern: /^0\d{9}$/, message: 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0' },
              ]}
            >
              <Input maxLength={10} />
            </Form.Item>
            <Form.Item
              label="Email"
              name="email"
              rules={[
                { type: 'email', message: 'Email không hợp lệ' },
                { max: 100, message: 'Email không được vượt quá 100 ký tự' },
              ]}
            >
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item
              label="Địa chỉ"
              name="diaChi"
              rules={[{ max: 255, message: 'Địa chỉ không được vượt quá 255 ký tự' }]}
            >
              <Input.TextArea rows={3} maxLength={255} showCount />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={submitting}>
              Lưu thay đổi
            </Button>
          </Form>
        ) : (
          <Form layout="vertical" onFinish={handleSubmit}>
            <Form.Item
              label="Họ và tên"
              name="hoTen"
              rules={[
                { required: true, whitespace: true, message: 'Vui lòng nhập họ tên' },
                { max: 100, message: 'Họ tên không được vượt quá 100 ký tự' },
              ]}
            >
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item
              label="Số điện thoại"
              name="sdt"
              rules={[
                { required: true, message: 'Vui lòng nhập số điện thoại' },
                { pattern: /^0\d{9}$/, message: 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0' },
              ]}
            >
              <Input maxLength={10} inputMode="numeric" />
            </Form.Item>
            <Form.Item
              label="CCCD"
              name="cccd"
              rules={[
                { required: true, message: 'Vui lòng nhập CCCD' },
                { pattern: /^\d{12}$/, message: 'CCCD phải gồm đúng 12 chữ số' },
              ]}
            >
              <Input maxLength={12} inputMode="numeric" />
            </Form.Item>
            <Form.Item
              label="Email"
              name="email"
              rules={[
                { type: 'email', message: 'Email không hợp lệ' },
                { max: 100, message: 'Email không được vượt quá 100 ký tự' },
              ]}
            >
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item
              label="Giới tính"
              name="gioiTinh"
              rules={[{ required: true, message: 'Vui lòng chọn giới tính' }]}
            >
              <Select
                options={[
                  { value: 'Nam', label: 'Nam' },
                  { value: 'Nữ', label: 'Nữ' },
                  { value: 'Khác', label: 'Khác' },
                ]}
              />
            </Form.Item>
            <Form.Item
              label="Ngày sinh"
              name="ngaySinh"
              rules={[
                { required: true, message: 'Vui lòng chọn ngày sinh' },
                {
                  validator: (_, value) => isAtLeast12(value)
                    ? Promise.resolve()
                    : Promise.reject(new Error('Hội viên phải đủ 12 tuổi theo quy định hiện tại')),
                },
              ]}
            >
              <Input type="date" />
            </Form.Item>
            <Form.Item
              label="Địa chỉ"
              name="diaChi"
              rules={[{ max: 255, message: 'Địa chỉ không được vượt quá 255 ký tự' }]}
            >
              <Input.TextArea rows={3} maxLength={255} showCount />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={submitting}>
              Đăng ký hội viên
            </Button>
          </Form>
        )}
          </Card>
        </Spin>
      )}
    </Space>
  );
}
