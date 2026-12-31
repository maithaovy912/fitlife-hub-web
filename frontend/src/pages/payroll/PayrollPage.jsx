import { formatDate, formatVnd } from '../../utils/displayFormat';
import { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Input, Modal, Space, Table, Tabs, Tag, message } from 'antd';
import { CheckCircleOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import './PayrollPage.css';

const approved = (row) => row.trangThai === 'Đã duyệt';
const ready = (row) => row.trangThai === 'Chưa duyệt' && !row.canTinhLai && !row.canLapLai;
const sum = (rows, key) => rows.reduce((total, r) => total + BigInt(r[key] ?? 0), 0n);
const amount = (title, dataIndex) => ({
  title,
  dataIndex,
  className: 'numeric-value',
  align: 'right',
  render: formatVnd,
});
const name = {
  title: 'Nhân viên',
  dataIndex: 'hoTen',
  width: 215,
  render: (value, row) => (
    <>
      <strong>{value}</strong>
      <small>
        {row.maNV} · {row.chucVu}
      </small>
    </>
  ),
};

export default function PayrollPage() {
  const { user } = useAuth();
  const [notice, messages] = message.useMessage();
  const [modal, dialogs] = Modal.useModal();
  const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).slice(0, 7);
  const maxMonth = currentMonth < '2100-12' ? currentMonth : '2100-12';
  const [month, setMonth] = useState(maxMonth);
  const [year, number] = month.split('-').map(Number);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('salary');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null);
  const maCN = user.maCN;
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '2000-01' && month <= maxMonth;

  useEffect(() => {
    setData(null);
    setDetail(null);
    setError('');
    if (!valid) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    api
      .get('/payroll', { signal, params: { maCN, nam: year, thang: number } })
      .then((res) => {
        if (!signal.aborted) setData(res.data);
      })
      .catch((err) => {
        if (!signal.aborted) setError(err?.message || 'Không tải được bảng lương.');
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [maCN, number, year, valid, refresh]);

  const items = data?.nam === year && data?.thang === number && data?.maCN === maCN ? data.items : [];
  const trainers = items.filter((r) => r.donGiaHienTai != null);
  const pending = items.filter((r) => !approved(r));
  const openTrainers = trainers.filter((r) => !approved(r));
  const needsCalculation = trainers.some((r) => r.canTinhLai);
  const needsGeneration = pending.some((r) => !r.trangThai || r.canLapLai);
  const commission = tab === 'commission';
  const shown = (commission ? trainers : items).filter((r) =>
    (r.maNV + ' ' + r.hoTen).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const busy = loading || saving || !!error;
  const period = number + '/' + year;

  async function confirm(action, row) {
    if (!data || busy || !items.length) return;
    const targets = row ? [row] : pending;
    const calculate = action === 'commissions/calculate';
    const generate = action === 'generate';
    const title = calculate
      ? 'Tính hoa hồng HLV'
      : generate
        ? 'Lập bảng lương'
        : 'Duyệt lương và chốt hoa hồng';
    const accepted = await modal.confirm({
      title,
      okText: calculate ? 'Tính hoa hồng' : generate ? 'Lập bảng' : 'Xác nhận duyệt',
      cancelText: 'Hủy',
      content: (
        <>
          <p>
            {maCN} · Tháng {period} · {row ? row.hoTen + ' (' + row.maNV + ')' : 'Toàn chi nhánh'}
          </p>
          {calculate ? (
            <p>
              Tính lại cho {openTrainers.length} HLV theo đơn giá hiện tại và các buổi đã hoàn thành trong
              tháng.
            </p>
          ) : generate ? (
            <p>
              Cập nhật {pending.length} dòng chưa duyệt theo lương cơ bản và đơn giá hiện tại. Các dòng đã
              duyệt giữ nguyên.
            </p>
          ) : (
            <>
              <p>
                {targets.length} nhân viên · Tổng lương{' '}
                <strong>{formatVnd(sum(targets, 'tongLuong'))}</strong>
              </p>
              <p>
                Người duyệt {user.hoTen} ({user.maNV}). Sau khi duyệt, không thể tính lại lương và hoa hồng
                của các nhân viên này.
              </p>
            </>
          )}
        </>
      ),
    });
    if (!accepted) return;
    setSaving(true);
    try {
      const res = await api.post('/payroll/' + action, {
        maCN,
        thang: number,
        nam: year,
        version: data.version,
        ...(row && { maNV: row.maNV }),
      });
      setData(res.data);
      notice.success(title + ' thành công · ' + res.data.soDong + ' dòng');
    } catch (err) {
      setError(err?.message || 'Không xác định được kết quả. Tải lại để kiểm tra.');
    } finally {
      setSaving(false);
    }
  }

  const approval = {
    title: 'Phê duyệt',
    width: 165,
    render: (_, r) => {
      if (approved(r))
        return (
          <>
            <Tag color="success">Đã duyệt</Tag>
            <small>
              {r.maQLDuyet} · {formatDate(r.ngayDuyet)}
            </small>
          </>
        );
      if (r.canTinhLai) return <Tag color="orange">Cần tính hoa hồng</Tag>;
      if (!r.trangThai || r.canLapLai)
        return <Tag color="gold">{r.canLapLai ? 'Cần lập lại' : 'Chưa lập lương'}</Tag>;
      return (
        <Button
          size="small"
          disabled={busy}
          onClick={() => confirm(commission ? 'commissions/approve' : 'approve', r)}
        >
          Duyệt lương
        </Button>
      );
    },
  };
  const salaryColumns = [
    name,
    amount('Lương cơ bản', 'luongCoBan'),
    amount('Hoa hồng', 'tongHoaHong'),
    { ...amount('Tổng lương', 'tongLuong'), render: (v) => <strong>{formatVnd(v)}</strong> },
    approval,
  ];
  const trainerColumns = [
    name,
    {
      title: 'Buổi hoàn thành',
      render: (_, r) => (
        <Button type="link" onClick={() => setDetail(r)}>
          {r.buoiDay.length} buổi
        </Button>
      ),
    },
    { title: 'Đã tính', dataIndex: 'soBuoi', className: 'numeric-value', render: (v) => v ?? '—' },
    {
      title: 'Đơn giá',
      className: 'numeric-value',
      align: 'right',
      render: (_, r) => formatVnd(approved(r) ? r.donGia : r.donGiaHienTai),
    },
    amount('Hoa hồng đã tính', 'tienHoaHong'),
    approval,
  ];

  return (
    <section className="payroll">
      {messages}
      {dialogs}
      <header>
        <div>
          <h1 className="page-title">Lương và hoa hồng</h1>
          <span>Chi nhánh {maCN} · Nhân sự theo nơi công tác cuối tháng</span>
        </div>
        <Space>
          <Input
            type="month"
            aria-label="Kỳ lương"
            value={month}
            min="2000-01"
            max={maxMonth}
            disabled={saving}
            onChange={(e) => setMonth(e.target.value)}
          />
          <Button
            icon={<ReloadOutlined />}
            disabled={saving || !valid}
            loading={loading}
            onClick={() => setRefresh((n) => n + 1)}
          >
            Tải lại
          </Button>
        </Space>
      </header>
      {!valid && (
        <Alert
          type="warning"
          message={`Chọn kỳ lương từ 01/2000 đến ${maxMonth.slice(5)}/${maxMonth.slice(0, 4)}.`}
        />
      )}
      {error && (
        <Alert showIcon type="error" message={error} description="Tải lại dữ liệu trước khi tiếp tục." />
      )}
      {valid && !error && (
        <>
          <div className="payroll-totals">
            <div>
              Tổng lương đã lập<strong>{data ? formatVnd(sum(items, 'tongLuong')) : '—'}</strong>
            </div>
            <div>
              Hoa hồng đã tính<strong>{data ? formatVnd(sum(trainers, 'tienHoaHong')) : '—'}</strong>
            </div>
            <div>
              Đã duyệt<strong>{data ? items.length - pending.length + ' / ' + items.length : '—'}</strong>
            </div>
          </div>
          {needsCalculation ? (
            <Alert
              showIcon
              type="warning"
              message="Cần tính hoa hồng trước khi lập bảng lương."
              action={
                <Button size="small" onClick={() => setTab('commission')}>
                  Xem HLV
                </Button>
              }
            />
          ) : (
            needsGeneration && (
              <Alert
                showIcon
                type="info"
                message="Có nhân viên chưa lập lương hoặc số liệu đã thay đổi. Hãy lập bảng trước khi duyệt."
              />
            )
          )}
          <Tabs
            activeKey={tab}
            onChange={setTab}
            items={[
              { key: 'salary', label: 'Bảng lương tháng' },
              { key: 'commission', label: 'Hoa hồng HLV' },
            ]}
          />
          <div className="payroll-tools">
            <Input
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tìm tên hoặc mã nhân viên"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Space wrap>
              {commission ? (
                <Button
                  type="primary"
                  disabled={busy || !openTrainers.length}
                  onClick={() => confirm('commissions/calculate')}
                >
                  Tính hoa hồng
                </Button>
              ) : (
                <>
                  <Button
                    disabled={busy || !pending.length || needsCalculation}
                    onClick={() => confirm('generate')}
                  >
                    Lập bảng lương
                  </Button>
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    disabled={busy || !pending.length || !pending.every(ready) || !!query.trim()}
                    onClick={() => confirm('approve')}
                  >
                    Duyệt cả chi nhánh
                  </Button>
                </>
              )}
            </Space>
          </div>
          <p>
            {commission
              ? 'Tính theo tất cả buổi hoàn thành trong tháng, kể cả tại chi nhánh khác. Duyệt lương sẽ chốt cả hoa hồng.'
              : 'Số tiền hiển thị theo lần lập bảng gần nhất. Các tổng phía trên tính cho cả chi nhánh.'}
          </p>
          <Table
            key={tab + month + query}
            rowKey="maNV"
            size="middle"
            loading={loading || saving}
            dataSource={shown}
            columns={commission ? trainerColumns : salaryColumns}
            scroll={{ x: 860 }}
            pagination={{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }}
            locale={{ emptyText: query ? 'Không tìm thấy nhân viên.' : 'Chưa có nhân sự trong kỳ.' }}
          />
        </>
      )}
      <Drawer
        open={!!detail}
        onClose={() => setDetail(null)}
        title={'Buổi PT đã hoàn thành · ' + period}
        width={460}
      >
        {detail && (
          <>
            <h3>
              {detail.hoTen} · {detail.maNV}
            </h3>
            <p>
              <strong>{detail.buoiDay.length}</strong> buổi hoàn thành · <strong>{detail.soBuoi ?? 0}</strong>{' '}
              buổi đã tính
            </p>
            <Table
              size="small"
              rowKey="maLH"
              dataSource={detail.buoiDay}
              columns={[
                { title: 'Mã lịch', dataIndex: 'maLH' },
                { title: 'Chi nhánh', dataIndex: 'maCN' },
                {
                  title: 'Ngày tập',
                  dataIndex: 'ngayGioTap',
                  render: (v) => formatDate(v) + ' · ' + v.slice(11, 16),
                },
              ]}
            />
          </>
        )}
      </Drawer>
    </section>
  );
}
