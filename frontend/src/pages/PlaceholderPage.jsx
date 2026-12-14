import { Card, Typography, Tag } from 'antd';

const { Title, Paragraph } = Typography;

export default function PlaceholderPage({ screenCode, title, functions }) {
  return (
    <Card>
      <Tag color="geekblue" style={{ marginBottom: 8 }}>{screenCode}</Tag>
      <Title level={3}>{title}</Title>
      <Paragraph type="secondary">
        Khung màn hình đã sẵn sàng. Các chức năng M3 liên quan: <strong>{functions}</strong>.
      </Paragraph>
    </Card>
  );
}