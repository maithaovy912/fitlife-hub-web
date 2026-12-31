import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Card, Empty, Input, Space, Table, Tag, Typography } from 'antd';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import './MemberPages.css';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';
import { ACCESS, hasAnyRole } from '../../constants/roles';

const { Title, Text } = Typography;

export default function MemberListPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeQuery = searchParams.get('q') || '';
  const [query, setQuery] = useState(routeQuery);
  const [appliedQuery, setAppliedQuery] = useState(routeQuery);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const canWrite = hasAnyRole(user, ACCESS.memberWrite);

  useEffect(() => {
    setQuery(routeQuery);
    setAppliedQuery(routeQuery);
    setPage(1);
  }, [routeQuery]);

  const fetchMembers = useCallback(async () => {
    if (!appliedQuery.trim()) {
      setItems([]);
      setTotal(0);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const response = await api.get('/members/search', {
        params: { q: appliedQuery, page, size },
      });
      setItems(response.data?.items || []);
      setTotal(response.data?.total || 0);
    } catch (requestError) {
      setError(requestError?.message || 'Không thể tải danh sách hội viên');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [appliedQuery, page, size]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  const handleSearch = () => {
    const cleanQuery = query.trim();
    setPage(1);
    setSearchParams(cleanQuery ? { q: cleanQuery } : {});
    setAppliedQuery(cleanQuery);
  };

  const columns = [
    {
      title: 'Mã hội viên',
      dataIndex: 'maHV',
      key: 'maHV',
      width: 150,
      render: (value) => (
        <Text strong style={{ whiteSpace: 'nowrap' }}>
          {value}
        </Text>
      ),
    },
    { title: 'Họ và tên', dataIndex: 'hoTen', key: 'hoTen' },
    { title: 'Số điện thoại', dataIndex: 'sdt', key: 'sdt', width: 132 },
    { title: 'CCCD', dataIndex: 'cccd', key: 'cccd', width: 132 },
    {
      title: 'Hạng',
      dataIndex: 'tenHang',
      key: 'tenHang',
      width: 96,
      render: (value) => <Tag color="blue">{value || '—'}</Tag>,
    },
    {
      title: 'Điểm thưởng',
      dataIndex: 'diemLoyalty',
      className: 'numeric-value',
      key: 'diemLoyalty',
      width: 128,
      align: 'right',
    },
    {
      title: '',
      key: 'actions',
      width: 96,
      render: (_, record) => (
        <Button type="link" onClick={() => navigate(`/members/${encodeURIComponent(record.maHV)}`)}>
          Chi tiết
        </Button>
      ),
    },
  ];

  return (
    <Space direction="vertical" size="large" style={{ display: 'flex' }}>
      <div className="member-page-heading">
        <div>
          <Title className="page-title" level={1} style={{ marginBottom: 4 }}>
            Hội viên
          </Title>
          <Text type="secondary">Tìm theo mã hội viên, họ tên, số điện thoại hoặc CCCD.</Text>
        </div>
        {canWrite && (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/members/new')}>
            Đăng ký hội viên
          </Button>
        )}
      </div>

      <Card>
        <Space.Compact style={{ width: '100%', maxWidth: 720 }}>
          <Input
            allowClear
            value={query}
            aria-label="Từ khóa tìm hội viên"
            placeholder="Nhập từ khóa"
            onChange={(event) => setQuery(event.target.value)}
            onPressEnter={handleSearch}
          />
          <Button icon={<SearchOutlined />} onClick={handleSearch}>
            Tìm kiếm
          </Button>
        </Space.Compact>
      </Card>

      {error && <Alert type="error" showIcon message={error} />}

      <Card title={appliedQuery ? `Kết quả tìm kiếm (${total})` : 'Danh sách hội viên'}>
        {!appliedQuery && !loading ? (
          <Empty description="Nhập từ khóa để tìm kiếm hội viên" />
        ) : !items.length && !loading && !error ? (
          <Empty description="Không tìm thấy hội viên phù hợp" />
        ) : (
          <Table
            rowKey="maHV"
            columns={columns}
            dataSource={items}
            loading={loading}
            scroll={{ x: 'max-content' }}
            pagination={{
              current: page,
              pageSize: size,
              total,
              showSizeChanger: true,
              locale: { items_per_page: '/ trang' },
              pageSizeOptions: [10, 20, 50, 100],
              showTotal: (count) => `${count} hội viên`,
              onChange: (nextPage, nextSize) => {
                if (nextSize !== size) setPage(1);
                else setPage(nextPage);
                setSize(nextSize);
              },
            }}
          />
        )}
      </Card>
    </Space>
  );
}
