import { formatDate, formatVnd } from '../../utils/displayFormat';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Button,
  Input,
  Result,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
  Timeline,
  message,
} from 'antd';
import { ArrowLeftOutlined, EditOutlined, PlusOutlined, SwapOutlined, UserOutlined } from '@ant-design/icons';
import { useAuth } from '../../contexts/AuthContext';
import { EMPLOYEE_ROLES, ROLE } from '../../constants/roles';
import api from '../../services/api';
import StaffEditor from './StaffEditor';
import TransferModal from './TransferModal';
import './StaffPage.css';

const options = (values) => values.map((value) => ({ value, label: value }));
const status = (value) => <Tag color={value === 'Còn hoạt động' ? 'success' : 'default'}>{value}</Tag>;

function Directory({ data, query, filter, add, loading }) {
  const { summary } = data;
  const columns = [
    { title: 'Mã NV', dataIndex: 'maNV', width: 100 },
    {
      title: 'Họ tên',
      dataIndex: 'hoTen',
      render: (name, row) => (
        <Link to={'/staff/' + row.maNV}>
          <strong>{name}</strong>
        </Link>
      ),
    },
    { title: 'Chức vụ', dataIndex: 'chucVu' },
    { title: 'Số điện thoại', dataIndex: 'sdt' },
    { title: 'Bắt đầu tại CN', dataIndex: 'ngayBatDau', render: formatDate },
    { title: 'Tài khoản', dataIndex: 'trangThai', render: status },
    { title: '', render: (_, row) => <Link to={'/staff/' + row.maNV}>Chi tiết</Link> },
  ];
  return (
    <>
      <header>
        <div>
          <div className="staff-eyebrow">{summary.tenCN}</div>
          <h1 className="page-title">Nhân sự & Công tác</h1>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={add}>
          Thêm nhân viên
        </Button>
      </header>
      <div className="staff-stats">
        {[
          ['Tổng nhân sự', summary.total],
          ['Huấn luyện viên', summary.hlv],
          ['Lễ tân', summary.leTan],
          ['Nhân viên bán hàng', summary.banHang],
        ].map(([label, value]) => (
          <div key={label}>
            {label}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="staff-filter">
        <Input.Search
          allowClear
          defaultValue={query.q}
          placeholder="Tìm theo mã, họ tên hoặc SĐT"
          maxLength={100}
          onSearch={(q) => filter({ q: q.trim() })}
        />
        <Select
          allowClear
          placeholder="Tất cả chức vụ"
          aria-label="Chức vụ"
          options={options(EMPLOYEE_ROLES)}
          value={query.chucVu}
          onChange={(chucVu) => filter({ chucVu })}
        />
        <Select
          allowClear
          placeholder="Trạng thái tài khoản"
          aria-label="Trạng thái tài khoản"
          options={options(['Còn hoạt động', 'Ngừng hoạt động'])}
          value={query.trangThai}
          onChange={(trangThai) => filter({ trangThai })}
        />
      </div>
      <Table
        loading={loading}
        rowKey="maNV"
        size="middle"
        columns={columns}
        dataSource={data.items}
        scroll={{ x: 840 }}
        locale={{ emptyText: 'Không tìm thấy nhân viên' }}
        pagination={{
          current: query.page,
          pageSize: 10,
          total: data.total,
          showSizeChanger: false,
          showTotal: (n) => n + ' nhân viên',
          onChange: (page) => filter({ page }),
        }}
      />
    </>
  );
}

function Profile({ person, manager, edit, transfer }) {
  const pending = person.history.find((h) => h.period === 'future');
  const fields = [
    ['Mã nhân viên', person.maNV],
    ['Số điện thoại', person.sdt],
    ['Tên đăng nhập', person.tenDangNhap],
    ['Lương cơ bản', formatVnd(person.luongCoBan) + '/tháng'],
  ];
  if (person.chucVu === ROLE.TRAINER)
    fields.push(
      ['Chứng chỉ', person.chungChi],
      ['Chuyên môn', person.chuyenMon],
      ['Đơn giá hoa hồng', formatVnd(person.donGiaHoaHong) + '/buổi'],
    );
  return (
    <>
      {manager && (
        <Link to="/staff">
          <ArrowLeftOutlined /> Danh sách nhân viên
        </Link>
      )}
      <header>
        <Space size={16}>
          <Avatar size={58} style={{ background: '#e5f1ff', color: '#1468bd' }} icon={<UserOutlined />} />
          <div>
            <Space wrap>
              <h1 className="page-title">{person.hoTen}</h1>
              {status(person.trangThai)}
            </Space>
            <p>
              {person.chucVu} · {person.tenCN}
            </p>
          </div>
        </Space>
        {manager && (
          <Space wrap>
            <Button icon={<EditOutlined />} onClick={edit}>
              Chỉnh sửa
            </Button>
            {person.chucVu !== ROLE.BRANCH_MANAGER && (
              <Button type="primary" icon={<SwapOutlined />} disabled={!!pending} onClick={transfer}>
                Điều chuyển
              </Button>
            )}
          </Space>
        )}
      </header>
      {pending && (
        <Alert
          type="info"
          showIcon
          message={'Sẽ chuyển đến ' + pending.tenCNMoi + ' từ ' + formatDate(pending.ngayBatDau)}
        />
      )}
      <div className="staff-details">
        <section>
          <h2>Hồ sơ nhân viên</h2>
          <dl>
            {fields.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value || 'Chưa cập nhật'}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h2>Lịch sử công tác</h2>
          <Timeline
            items={person.history.map((row) => ({
              color: { current: 'green', future: 'blue', past: 'gray' }[row.period],
              children: (
                <>
                  <strong>{row.tenCNMoi}</strong> · {row.maCNMoi}
                  <p>
                    {formatDate(row.ngayBatDau)} –{' '}
                    {row.ngayKetThuc
                      ? formatDate(row.ngayKetThuc)
                      : row.period === 'future'
                        ? 'Chưa xác định'
                        : 'Hiện tại'}
                  </p>
                  {row.period !== 'past' && (
                    <Tag color={row.period === 'current' ? 'green' : 'blue'}>
                      {row.period === 'current' ? 'Đang công tác' : 'Sắp điều chuyển'}
                    </Tag>
                  )}
                </>
              ),
            }))}
          />
        </section>
      </div>
    </>
  );
}

export default function StaffPage() {
  const { user } = useAuth();
  const { id } = useParams();
  const manager = user.laQuanLy;
  const target = id || (manager ? null : user.maNV);
  const navigate = useNavigate();
  const [query, setQuery] = useState({ page: 1 });
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [notice, holder] = message.useMessage();
  const path = target ? '/staff/' + encodeURIComponent(target) : '/staff';
  const data = result?.path === path ? result.data : null;

  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    setError('');
    setPanel(null);
    api
      .get(path, { signal: abort.signal, params: target ? undefined : query })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        if (!target && query.page > 1 && !data.items.length) setQuery((q) => ({ ...q, page: 1 }));
        else setResult({ path, data });
      })
      .catch((err) => {
        if (!abort.signal.aborted) setError(err?.message || 'Không thể tải nhân sự.');
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => abort.abort();
  }, [path, target, query, refresh]);

  function saved(text) {
    setPanel(null);
    notice.success(text);
    setRefresh((n) => n + 1);
  }

  if (error)
    return (
      <Result
        status="warning"
        title={error}
        extra={
          <Space>
            <Button onClick={() => setRefresh((n) => n + 1)}>Thử lại</Button>
            <Link to="/staff">Về trang nhân sự</Link>
          </Space>
        }
      />
    );
  if (!data) return <Skeleton active paragraph={{ rows: 10 }} />;
  return (
    <section className="staff-page">
      {holder}
      {target ? (
        <Profile
          person={data}
          manager={manager}
          edit={() => setPanel('edit')}
          transfer={() => setPanel('transfer')}
        />
      ) : (
        <Directory
          data={data}
          query={query}
          loading={loading}
          add={() => setPanel('edit')}
          filter={(values) => setQuery((q) => ({ ...q, page: 1, ...values }))}
        />
      )}
      {panel === 'edit' && (
        <StaffEditor
          person={target ? data : null}
          onClose={() => setPanel(null)}
          onReload={() => {
            setPanel(null);
            setResult(null);
            setRefresh((n) => n + 1);
          }}
          onSaved={saved}
        />
      )}
      {panel === 'transfer' && (
        <TransferModal
          person={data}
          onClose={() => setPanel(null)}
          onSaved={(move) => {
            saved('Đã ghi nhận điều chuyển đến ' + move.maCNMoi + ' từ ' + formatDate(move.ngayBatDau));
            navigate('/staff', { replace: true });
          }}
        />
      )}
    </section>
  );
}
