import { formatVnd, formatDate } from '../../utils/displayFormat';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Card, Descriptions, Empty, Space, Spin, Table, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, EditOutlined } from '@ant-design/icons';
import './MemberPages.css';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../../constants/roles';

const { Title, Text } = Typography;

export default function MemberDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [member, setMember] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const canWrite = hasAnyRole(user, ACCESS.memberWrite);

  const fetchMember = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get(`/members/${encodeURIComponent(id)}`);
      setMember(response.data);
    } catch (requestError) {
      setError(requestError?.message || 'Không thể tải hồ sơ hội viên');
      setMember(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchMember();
  }, [fetchMember]);

  const packageColumns = [
    {
      title: 'Gói dịch vụ',
      key: 'package',
      render: (_, record) => (
        <div>
          <Text strong>{record.tenGoi || '—'}</Text>
          <div>
            <Text type="secondary">
              {record.loaiGoi || '—'} · HĐ {record.maHD || '—'}
            </Text>
          </div>
        </div>
      ),
    },
    {
      title: 'Thời hạn',
      key: 'dates',
      render: (_, record) => `${formatDate(record.ngayBatDau)} – ${formatDate(record.ngayHetHan)}`,
    },
    {
      title: 'Buổi PT còn lại',
      dataIndex: 'soBuoiPTConLai',
      className: 'numeric-value',
      key: 'soBuoiPTConLai',
      render: (value) => value ?? '—',
    },
    {
      title: 'Spa',
      dataIndex: 'daSuDungSpa',
      key: 'daSuDungSpa',
      render: (used, record) => {
        if (record.loaiGoi !== 'Spa') {
          return '—';
        }

        return used ? 'Đã sử dụng' : 'Chưa sử dụng';
      },
    },
    {
      title: 'Trạng thái',
      dataIndex: 'trangThai',
      key: 'trangThai',
      render: (value) => (
        <Tag color={value === 'Đang hiệu lực' ? 'green' : value === 'Hết hạn' ? 'orange' : 'default'}>
          {value || '—'}
        </Tag>
      ),
    },
  ];

  if (loading) {
    return (
      <div style={{ padding: 64, textAlign: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <Space direction="vertical" size="large" style={{ display: 'flex' }}>
      <div className="member-page-heading">
        <div>
          <Title className="page-title" level={1} style={{ marginBottom: 4 }}>
            {member?.hoTen || 'Hồ sơ hội viên'}
          </Title>
          <Text type="secondary">
            Mã hội viên <Text strong>{id}</Text>
          </Text>
        </div>
        <Space wrap>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/members')}>
            Danh sách hội viên
          </Button>
          {member && canWrite && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => navigate(`/members/${encodeURIComponent(member.maHV)}/edit`)}
            >
              Cập nhật hồ sơ
            </Button>
          )}
        </Space>
      </div>

      {error ? (
        <Alert
          type="error"
          showIcon
          message={error}
          action={<Button onClick={fetchMember}>Thử lại</Button>}
        />
      ) : member ? (
        <>
          <Card title="Thông tin hồ sơ">
            <Descriptions size="small" bordered column={{ xs: 1, sm: 2, lg: 3 }}>
              <Descriptions.Item label="Số điện thoại">{member.sdt || '—'}</Descriptions.Item>
              <Descriptions.Item label="Email">{member.email || '—'}</Descriptions.Item>
              <Descriptions.Item label="CCCD">{member.cccd || '—'}</Descriptions.Item>
              <Descriptions.Item label="Giới tính">{member.gioiTinh || '—'}</Descriptions.Item>
              <Descriptions.Item label="Ngày sinh">{formatDate(member.ngaySinh)}</Descriptions.Item>
              <Descriptions.Item label="Ngày đăng ký">{formatDate(member.ngayDangKy)}</Descriptions.Item>
              <Descriptions.Item label="Địa chỉ" span={3}>
                {member.diaChi || '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Hạng hội viên">
                <Tag color="blue">{member.tenHang || '—'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Điểm thưởng">
                <strong className="numeric-value">{member.diemLoyalty ?? '—'}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Chi tiêu 12 tháng">
                <strong className="numeric-value">{formatVnd(member.tongChiTieu12T)}</strong>
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title={`Gói dịch vụ sở hữu (${member.goiSoHuu?.length || 0})`}>
            {member.goiSoHuu?.length ? (
              <Table
                rowKey={(record) => `${record.maHD}-${record.stt}`}
                columns={packageColumns}
                dataSource={member.goiSoHuu}
                pagination={false}
                scroll={{ x: 850 }}
              />
            ) : (
              <Empty description="Hội viên chưa có gói dịch vụ" />
            )}
          </Card>
        </>
      ) : (
        <Empty description="Không tìm thấy hồ sơ hội viên" />
      )}
    </Space>
  );
}
