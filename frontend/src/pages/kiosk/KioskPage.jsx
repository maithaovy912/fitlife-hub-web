import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Segmented, Select, Spin, Tag, Typography } from 'antd';
import { LoginOutlined, LogoutOutlined, ReloadOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

const { Title, Text } = Typography;

const SERVICE_OPTIONS = [
  { value: 'Gym', label: 'Gym' },
  { value: 'Yoga', label: 'Yoga' },
  { value: 'GroupX', label: 'GroupX' },
  { value: 'PT 1-1', label: 'PT 1-1' },
  { value: 'Spa', label: 'Spa' },
];

export default function KioskPage() {
  const { user } = useAuth();
  const maCN = user?.maCN || '';
  const [gates, setGates] = useState([]);
  const [gate, setGate] = useState(undefined);
  const [mode, setMode] = useState('Vào');
  const [service, setService] = useState('Gym');
  const [maHV, setMaHV] = useState('');
  const [loadingGates, setLoadingGates] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [result, setResult] = useState(null);
  const [latencyMs, setLatencyMs] = useState(null);
  const inputRef = useRef(null);
  const hideTimerRef = useRef(null);

  const loadGates = async () => {
    if (!maCN) {
      setLoadError('Tài khoản không có mã chi nhánh.');
      setLoadingGates(false);
      return;
    }
    setLoadingGates(true);
    setLoadError('');
    try {
      const response = await api.get('/kiosk/gates');
      const gateRows = response.data || [];
      const options = gateRows
        .map((item) => ({
          value: item.maCua || item.MaCua,
          label: item.tenThietBi
            ? `${item.maCua || item.MaCua} - ${item.tenThietBi}`
            : item.MaCua || item.maCua,
        }))
        .filter((item) => item.value);
      setGates(options);
      setGate((current) => current || options[0]?.value);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Không thể tải danh sách cửa.'));
      setGates([]);
    } finally {
      setLoadingGates(false);
    }
  };

  useEffect(() => {
    loadGates();
  }, [maCN]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [gate, mode]);

  useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

  const showResult = (nextResult) => {
    setResult(nextResult);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setResult(null), 3000);
  };

  const clearResult = () => {
    window.clearTimeout(hideTimerRef.current);
    setResult(null);
    setSubmitError('');
    setLatencyMs(null);
  };

  const submit = async () => {
    if (submitting || loadingGates) return;
    clearResult();
    if (!gate) {
      setSubmitError('Vui lòng chọn cửa.');
      inputRef.current?.focus();
      return;
    }
    const memberCode = maHV.trim();
    if (!memberCode) {
      setSubmitError('Vui lòng nhập hoặc quét mã hội viên.');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = mode === 'Vào' ? '/kiosk/checkin' : '/kiosk/checkout';
      const body =
        mode === 'Vào'
          ? { maHV: memberCode, maCuaVao: gate, loaiVao: service }
          : { maHV: memberCode, maCuaRa: gate };
      const response = await api.post(endpoint, body);
      setLatencyMs(response?.latencyMs ?? null);
      const allowed =
        response?.success === true && (response.data?.ketQua === undefined || response.data.ketQua === 1);
      showResult({
        success: allowed,
        mode,
        memberCode,
        data: response?.data,
        message: response?.message || 'Không xác nhận được quyền qua cổng.',
      });
    } catch (error) {
      setLatencyMs(error?.latencyMs ?? null);
      showResult({
        success: false,
        mode,
        memberCode,
        message: getErrorMessage(error, 'Không thể gửi yêu cầu.'),
      });
    } finally {
      setMaHV('');
      setSubmitting(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const latencyColor =
    latencyMs == null ? 'default' : latencyMs < 50 ? 'success' : latencyMs < 100 ? 'warning' : 'error';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        overflow: 'auto',
        background: 'linear-gradient(#e4f3fa, #f8fcfe)',
        color: '#193952',
        padding: '24px',
      }}
    >
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
            alignItems: 'center',
            marginBottom: 24,
          }}
        >
          <Link to="/dashboard" style={{ color: '#376c9b' }}>
            ← Về tổng quan
          </Link>
          <Title className="page-title" level={1} style={{ margin: 0 }}>
            Kiosk vào/ra
          </Title>
          <Tag color={latencyColor} style={{ fontSize: 15, padding: '6px 10px' }}>
            Thời gian phản hồi: {latencyMs == null ? '—' : latencyMs + ' ms'}
          </Tag>
        </div>

        {loadError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message={loadError}
            action={
              <Button icon={<ReloadOutlined />} onClick={loadGates}>
                Thử lại
              </Button>
            }
          />
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16,
            marginBottom: 16,
          }}
        >
          <div>
            <Text style={{ color: '#536e80', display: 'block', marginBottom: 6 }}>Cổng · {maCN}</Text>
            <Spin spinning={loadingGates}>
              <Select
                style={{ width: '100%' }}
                size="large"
                value={gate}
                options={gates}
                disabled={submitting || loadingGates}
                onChange={(value) => {
                  clearResult();
                  setGate(value);
                }}
                placeholder="Chọn cửa"
              />
            </Spin>
          </div>
          <div>
            <Text style={{ color: '#536e80', display: 'block', marginBottom: 6 }}>Chế độ</Text>
            <Segmented
              block
              size="large"
              value={mode}
              options={[
                { value: 'Vào', label: 'Vào', icon: <LoginOutlined /> },
                { value: 'Ra', label: 'Ra', icon: <LogoutOutlined /> },
              ]}
              disabled={submitting}
              onChange={(value) => {
                clearResult();
                setMode(value);
              }}
            />
          </div>
          {mode === 'Vào' && (
            <div>
              <Text style={{ color: '#536e80', display: 'block', marginBottom: 6 }}>Loại dịch vụ</Text>
              <Select
                style={{ width: '100%' }}
                size="large"
                value={service}
                options={SERVICE_OPTIONS}
                disabled={submitting}
                onChange={(value) => {
                  clearResult();
                  setService(value);
                  inputRef.current?.focus();
                }}
              />
            </div>
          )}
        </div>

        {submitError && <Alert type="error" showIcon message={submitError} style={{ marginBottom: 16 }} />}

        <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
          <Input
            ref={inputRef}
            size="large"
            value={maHV}
            onChange={(event) => {
              if (result || submitError) clearResult();
              setMaHV(event.target.value);
            }}
            onPressEnter={submit}
            placeholder="Quét hoặc nhập mã hội viên"
            style={{ height: 72, fontSize: 24 }}
            disabled={submitting}
          />
          <Button
            type="primary"
            size="large"
            loading={submitting}
            disabled={loadingGates || !gate || submitting}
            onClick={submit}
            style={{ height: 72, minWidth: 130 }}
          >
            Xác nhận {mode.toLowerCase()}
          </Button>
        </div>

        {submitting && (
          <div role="status" style={{ textAlign: 'center', fontSize: 22 }}>
            <Spin /> Đang kiểm tra hội viên…
          </div>
        )}
        {result && (
          <div
            role="status"
            style={{
              minHeight: 230,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'center',
              textAlign: 'center',
              borderRadius: 16,
              background: result.success ? '#067647' : '#b42318',
              boxShadow: '0 12px 32px rgba(0,0,0,.35)',
              padding: 24,
            }}
          >
            <div style={{ fontSize: 38, fontWeight: 800 }}>{result.success ? 'MỞ CỔNG' : 'TỪ CHỐI'}</div>
            <Text style={{ color: '#fff', fontSize: 18 }}>
              {result.memberCode} · {result.mode} · {gate}
            </Text>
            {result.success ? (
              <>
                <Text style={{ color: '#fff', fontSize: 28, marginTop: 12 }}>
                  {result.mode === 'Ra' && result.data?.thoiLuongTap != null
                    ? `Thời lượng tập: ${result.data.thoiLuongTap} phút`
                    : result.data?.tenHoiVien || result.data?.hoTen || 'Hội viên'}
                </Text>
                {result.mode !== 'Ra' && (result.data?.tenHang || result.data?.hangHoiVien) && (
                  <Text style={{ color: '#d1fadf', fontSize: 18 }}>
                    Hạng: {result.data.tenHang || result.data.hangHoiVien}
                  </Text>
                )}
              </>
            ) : (
              <Text style={{ color: '#fff', fontSize: 22, marginTop: 12 }}>{result.message}</Text>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
