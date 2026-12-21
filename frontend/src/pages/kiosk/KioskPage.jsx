import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Segmented, Select, Spin, Tag, Typography } from 'antd';
import { LoginOutlined, LogoutOutlined, ReloadOutlined } from '@ant-design/icons';
import api from '../../services/api';
import { useAuth } from '../../contexts/AuthContext';

const { Title, Text } = Typography;

const SERVICE_OPTIONS = [
  { value: 'Gym', label: 'Gym' },
  { value: 'Yoga', label: 'Yoga' },
  { value: 'GroupX', label: 'GroupX' },
  { value: 'PT 1-1', label: 'PT 1-1' },
  { value: 'Spa', label: 'Spa' },
];

function errorMessage(error, fallback) {
  return error?.message || error?.data?.message || fallback;
}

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
  const [latencyMs, setLatencyMs] = useState(0);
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
      let response;
      try {
        response = await api.get(`/kiosk/gates?maCN=${encodeURIComponent(maCN)}`);
      } catch {
        response = await api.get(`/branches/${encodeURIComponent(maCN)}`);
      }
      const payload = response.data ?? response;
      const gateRows = payload.gates || payload.data?.gates || payload.cua || [];
      const options = gateRows.map((item) => ({
        value: item.maCua || item.MaCua,
        label: item.tenThietBi
          ? `${item.maCua || item.MaCua} - ${item.tenThietBi}`
          : item.MaCua || item.maCua,
      })).filter((item) => item.value);
      setGates(options);
      setGate((current) => current || options[0]?.value);
    } catch (error) {
      setLoadError(errorMessage(error, 'Không thể tải danh sách cửa.'));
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

  const submit = async () => {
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
    setSubmitError('');
    try {
      const endpoint = mode === 'Vào' ? '/kiosk/checkin' : '/kiosk/checkout';
      const body = mode === 'Vào'
        ? { maHV: memberCode, maCua: gate, loaiVao: service }
        : { maHV: memberCode, maCua: gate };
      const response = await api.post(endpoint, body);
      setLatencyMs(Number(response.latencyMs ?? 0));
      showResult({ success: true, data: response.data, message: response.message });
    } catch (error) {
      setLatencyMs(Number(error?.latencyMs ?? 0));
      setSubmitError(errorMessage(error, 'Không thể gửi yêu cầu.'));
      showResult({ success: false, message: errorMessage(error, 'Không thể gửi yêu cầu.') });
    } finally {
      setMaHV('');
      setSubmitting(false);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  };

  const latencyColor = latencyMs < 50 ? 'success' : latencyMs < 100 ? 'warning' : 'error';

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000, overflow: 'auto',
      background: '#101828', color: '#fff', padding: '24px',
    }}>
      <div style={{ maxWidth: 980, margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center', marginBottom: 24 }}>
          <Title level={2} style={{ color: '#fff', margin: 0 }}>FITLIFE KIOSK</Title>
          <Tag color={latencyColor} style={{ fontSize: 14, padding: '6px 10px' }}>
            Thời gian phản hồi: {latencyMs} ms
          </Tag>
        </div>

        {loadError && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message={loadError}
            action={<Button icon={<ReloadOutlined />} onClick={loadGates}>Thử lại</Button>}
          />
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 16 }}>
          <div>
            <Text style={{ color: '#d0d5dd', display: 'block', marginBottom: 6 }}>Cửa</Text>
            <Spin spinning={loadingGates}>
              <Select
                style={{ width: '100%' }}
                size="large"
                value={gate}
                options={gates}
                onChange={setGate}
                placeholder="Chọn cửa"
              />
            </Spin>
          </div>
          <div>
            <Text style={{ color: '#d0d5dd', display: 'block', marginBottom: 6 }}>Chế độ</Text>
            <Segmented
              block
              size="large"
              value={mode}
              options={[
                { value: 'Vào', icon: <LoginOutlined /> },
                { value: 'Ra', icon: <LogoutOutlined /> },
              ]}
              onChange={setMode}
            />
          </div>
          {mode === 'Vào' && (
            <div>
              <Text style={{ color: '#d0d5dd', display: 'block', marginBottom: 6 }}>Loại dịch vụ</Text>
              <Select style={{ width: '100%' }} size="large" value={service} options={SERVICE_OPTIONS} onChange={setService} />
            </div>
          )}
        </div>

        {submitError && <Alert type="error" showIcon message={submitError} style={{ marginBottom: 16 }} />}

        <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
          <Input
            ref={inputRef}
            size="large"
            value={maHV}
            onChange={(event) => setMaHV(event.target.value)}
            onPressEnter={submit}
            placeholder="Quét hoặc nhập mã hội viên"
            style={{ height: 72, fontSize: 24 }}
            disabled={submitting}
          />
          <Button type="primary" size="large" loading={submitting} onClick={submit} style={{ height: 72, minWidth: 130 }}>
            Gửi
          </Button>
        </div>

        {result && (
          <div style={{
            minHeight: 230, display: 'flex', flexDirection: 'column',
            justifyContent: 'center', alignItems: 'center', textAlign: 'center',
            borderRadius: 16, background: result.success ? '#067647' : '#b42318',
            boxShadow: '0 12px 32px rgba(0,0,0,.35)', padding: 24,
          }}>
            <div style={{ fontSize: 38, fontWeight: 800 }}>
              {result.success ? 'MỞ CỔNG' : 'TỪ CHỐI'}
            </div>
            {result.success ? (
              <>
                <Text style={{ color: '#fff', fontSize: 28, marginTop: 12 }}>
                  {result.data?.tenHoiVien || result.data?.hoTen || 'Hội viên'}
                </Text>
                {(result.data?.tenHang || result.data?.hangHoiVien) && (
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
