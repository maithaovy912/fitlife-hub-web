import { Tag, Typography } from 'antd';
const { Text } = Typography;

const STATUS_COLOR = {
  'Đã đặt': 'processing',
  'Đã hoàn thành': 'success',
  Hủy: 'default',
};

export const renderMember = (_, r) => (
  <div>
    <Text strong>{r.tenHoiVien}</Text>
    <div style={{ fontSize: 13, color: '#666' }}>
      {r.maHV} · {r.sdtHoiVien}
    </div>
  </div>
);

export const renderTrainer = (_, r) => (
  <div>
    <div>
      {r.tenHLV} ({r.maHLV})
    </div>
    <Tag color="geekblue" style={{ marginTop: 2 }}>
      {r.maCN}
    </Tag>
  </div>
);

export const renderBookingStatus = (status) => <Tag color={STATUS_COLOR[status] || 'default'}>{status}</Tag>;
