import { useMemo, useState } from 'react';
import { Card, Empty, Progress, Segmented, Space, Tag, Tooltip, Typography } from 'antd';
import { BarChartOutlined, ClockCircleOutlined, FireOutlined, TeamOutlined } from '@ant-design/icons';

const { Text } = Typography;

function parseStartHour(khungGio) {
  if (typeof khungGio !== 'string') return 0;
  const m = /^(\d{2}):/.exec(khungGio);
  return m ? Number(m[1]) : 0;
}

export function OccupancyHourlyChart({ data = [], loading = false }) {
  const [mode, setMode] = useState('rate');
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const items = useMemo(() => {
    return data.map((row, idx) => ({
      ...row,
      idx,
      shortHour: typeof row.KhungGio === 'string' ? row.KhungGio.slice(0, 2) + 'h' : '',
      avgRate: Number(row.TyLeLapDayTB || 0),
      maxRate: Number(row.TyLeLapDayCaoNhat || 0),
      avgEntries: Number(row.LuotVaoTBMoiNgay || 0),
      avgPresent: Number(row.KhachTrungBinh || 0),
      maxPresent: Number(row.KhachCaoNhat || 0),
      totalEntries: Number(row.SoLuotVao || 0),
      capacity: Number(row.SucChuaToiDa || 0),
    }));
  }, [data]);

  const width = 760;
  const height = 280;
  const pad = { top: 24, right: 24, bottom: 38, left: 54 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMax = useMemo(() => {
    if (!items.length) return 100;
    if (mode === 'rate') {
      const top = Math.max(100, ...items.map((x) => x.maxRate));
      return Math.ceil(top / 10) * 10;
    }
    const top = Math.max(1, ...items.map((x) => Math.max(x.maxPresent, x.avgEntries, x.avgPresent)));
    return Math.ceil(top * 1.15);
  }, [items, mode]);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    ratio: r,
    value: yMax * r,
    y: pad.top + plotH * (1 - r),
  }));

  const count = items.length;
  const slotW = count > 0 ? plotW / count : plotW;
  const barW = Math.min(28, Math.max(8, slotW * 0.58));
  const threshold90Y = pad.top + plotH - (90 / yMax) * plotH;

  return (
    <Card
      size="small"
      loading={loading}
      title={
        <Space wrap>
          <BarChartOutlined />
          <span>Biểu đồ mật độ &amp; tỷ lệ lấp đầy theo khung giờ</span>
        </Space>
      }
      extra={
        <Segmented
          size="small"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'rate', label: 'Tỷ lệ (%)' },
            { value: 'count', icon: <TeamOutlined />, label: 'Lượt vào / Có mặt' },
          ]}
        />
      }
    >
      {!items.length ? (
        <Empty description="Chưa có dữ liệu khung giờ để vẽ biểu đồ" />
      ) : (
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', minWidth: 500, height: 'auto', display: 'block' }}
            role="img"
            aria-label="Biểu đồ mật độ và tỷ lệ lấp đầy theo khung giờ"
          >
            {yTicks.map((t) => (
              <g key={t.ratio}>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={t.y}
                  y2={t.y}
                  stroke={t.ratio === 0 ? '#d9d9d9' : '#f0f0f0'}
                  strokeDasharray={t.ratio === 0 ? undefined : '4 4'}
                />
                <text x={pad.left - 8} y={t.y + 4} textAnchor="end" fontSize="12" fill="#8c8c8c">
                  {mode === 'rate' ? `${Math.round(t.value)}%` : Math.round(t.value)}
                </text>
              </g>
            ))}

            {mode === 'rate' && (
              <g>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={threshold90Y}
                  y2={threshold90Y}
                  stroke="#ff4d4f"
                  strokeWidth="1.4"
                  strokeDasharray="6 4"
                />
                <text
                  x={width - pad.right - 2}
                  y={threshold90Y - 5}
                  textAnchor="end"
                  fontSize="11.5"
                  fill="#cf1322"
                  fontWeight="600"
                >
                  Ngưỡng cảnh báo 90%
                </text>
              </g>
            )}

            {items.map((item) => {
              const cx = pad.left + slotW * item.idx + slotW / 2;
              const isHovered = hoveredIdx === item.idx;
              const isOverload = item.maxRate >= 90;

              const tooltipContent = (
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Khung {item.KhungGio}</div>
                  <div>
                    Tổng lượt vào: <strong>{item.totalEntries}</strong> ({item.avgEntries.toFixed(2)}{' '}
                    lượt/ngày)
                  </div>
                  <div>
                    Khách có mặt TB: <strong>{item.avgPresent.toFixed(2)}</strong> / {item.capacity}
                  </div>
                  <div>
                    Khách có mặt cao nhất: <strong>{item.maxPresent}</strong> / {item.capacity}
                  </div>
                  <div style={{ marginTop: 2, color: isOverload ? '#ff7875' : '#91caff' }}>
                    Lấp đầy TB: <strong>{item.avgRate.toFixed(2)}%</strong> · Cao nhất:{' '}
                    <strong>{item.maxRate.toFixed(2)}%</strong>
                  </div>
                </div>
              );

              if (mode === 'rate') {
                const maxH = Math.max(item.maxRate > 0 ? 2 : 0, (item.maxRate / yMax) * plotH);
                const avgH = Math.max(item.avgRate > 0 ? 2 : 0, (item.avgRate / yMax) * plotH);
                return (
                  <Tooltip key={item.KhungGio} title={tooltipContent}>
                    <g
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredIdx(item.idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                    >
                      <rect
                        x={cx - slotW / 2}
                        y={pad.top}
                        width={slotW}
                        height={plotH}
                        fill={isHovered ? 'rgba(22, 119, 255, 0.05)' : 'transparent'}
                      />
                      <rect
                        x={cx - barW / 2}
                        y={pad.top + plotH - maxH}
                        width={barW}
                        height={maxH}
                        rx={4}
                        fill={isOverload ? '#ffccc7' : '#bae0ff'}
                        stroke={isOverload ? '#ff4d4f' : '#69b1ff'}
                        strokeWidth={isHovered ? 1.6 : 1}
                      />
                      <rect
                        x={cx - barW / 2 + 2}
                        y={pad.top + plotH - avgH}
                        width={Math.max(4, barW - 4)}
                        height={avgH}
                        rx={3}
                        fill={item.avgRate >= 90 ? '#cf1322' : isOverload ? '#ff4d4f' : '#1677ff'}
                      />
                    </g>
                  </Tooltip>
                );
              }

              const halfBar = Math.max(4, Math.min(12, barW / 2 - 1));
              const entryH = Math.max(item.avgEntries > 0 ? 2 : 0, (item.avgEntries / yMax) * plotH);
              const presentH = Math.max(item.avgPresent > 0 ? 2 : 0, (item.avgPresent / yMax) * plotH);
              const peakY = pad.top + plotH - (item.maxPresent / yMax) * plotH;

              return (
                <Tooltip key={item.KhungGio} title={tooltipContent}>
                  <g
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredIdx(item.idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <rect
                      x={cx - slotW / 2}
                      y={pad.top}
                      width={slotW}
                      height={plotH}
                      fill={isHovered ? 'rgba(22, 119, 255, 0.05)' : 'transparent'}
                    />
                    <rect
                      x={cx - halfBar - 1}
                      y={pad.top + plotH - entryH}
                      width={halfBar}
                      height={entryH}
                      rx={3}
                      fill="#13c2c2"
                    />
                    <rect
                      x={cx + 1}
                      y={pad.top + plotH - presentH}
                      width={halfBar}
                      height={presentH}
                      rx={3}
                      fill="#1677ff"
                    />
                    <circle
                      cx={cx}
                      cy={peakY}
                      r={isHovered ? 4.5 : 3}
                      fill="#fa8c16"
                      stroke="#fff"
                      strokeWidth="1.2"
                    />
                  </g>
                </Tooltip>
              );
            })}

            {items.map((item) => {
              const cx = pad.left + slotW * item.idx + slotW / 2;
              return (
                <text
                  key={`x-${item.KhungGio}`}
                  x={cx}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="12"
                  fill={hoveredIdx === item.idx ? '#1677ff' : item.maxRate >= 90 ? '#cf1322' : '#595959'}
                  fontWeight={hoveredIdx === item.idx || item.maxRate >= 90 ? '600' : '400'}
                >
                  {item.shortHour}
                </text>
              );
            })}
          </svg>

          <div
            style={{
              marginTop: 6,
              display: 'flex',
              gap: 16,
              flexWrap: 'wrap',
              fontSize: 13,
              color: '#595959',
            }}
          >
            {mode === 'rate' ? (
              <>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: '#1677ff',
                      marginRight: 6,
                    }}
                  />
                  Tỷ lệ lấp đầy TB
                </span>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: '#bae0ff',
                      border: '1px solid #69b1ff',
                      marginRight: 6,
                    }}
                  />
                  Tỷ lệ lấp đầy cao nhất
                </span>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: '#ff4d4f',
                      marginRight: 6,
                    }}
                  />
                  Cảnh báo từ 90%
                </span>
              </>
            ) : (
              <>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: '#13c2c2',
                      marginRight: 6,
                    }}
                  />
                  Lượt vào TB/ngày
                </span>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: '#1677ff',
                      marginRight: 6,
                    }}
                  />
                  Khách có mặt TB
                </span>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: '#fa8c16',
                      marginRight: 6,
                    }}
                  />
                  Khách có mặt cao nhất
                </span>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export function OccupancyPeakBreakdownChart({ data = [], loading = false }) {
  const { buckets, topSlots } = useMemo(() => {
    const groups = [
      { key: 'sang', label: 'Buổi sáng (05h – 12h)', entries: 0, peakRate: 0 },
      { key: 'chieu', label: 'Buổi chiều (12h – 17h)', entries: 0, peakRate: 0 },
      { key: 'toi', label: 'Buổi tối (17h – 22h)', entries: 0, peakRate: 0 },
    ];
    let totalEntries = 0;

    for (const row of data) {
      const hour = parseStartHour(row.KhungGio);
      const entries = Number(row.SoLuotVao || 0);
      const maxRate = Number(row.TyLeLapDayCaoNhat || 0);
      totalEntries += entries;

      const idx = hour < 12 ? 0 : hour < 17 ? 1 : 2;
      groups[idx].entries += entries;
      if (maxRate > groups[idx].peakRate) groups[idx].peakRate = maxRate;
    }

    const bucketsOut = groups.map((g) => ({
      ...g,
      sharePct: totalEntries > 0 ? Number(((g.entries * 100) / totalEntries).toFixed(1)) : 0,
    }));

    const topOut = [...data]
      .sort((a, b) => Number(b.TyLeLapDayCaoNhat || 0) - Number(a.TyLeLapDayCaoNhat || 0))
      .slice(0, 5);

    return { buckets: bucketsOut, topSlots: topOut };
  }, [data]);

  return (
    <Card
      size="small"
      loading={loading}
      title={
        <Space>
          <FireOutlined style={{ color: '#fa541c' }} />
          <span>Khung giờ cao điểm &amp; phân bổ buổi</span>
        </Space>
      }
      style={{ height: '100%' }}
    >
      {!data.length ? (
        <Empty description="Chưa có dữ liệu thống kê" />
      ) : (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div>
            <Text strong style={{ fontSize: 13 }}>
              Phân bổ lượt vào theo buổi
            </Text>
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {buckets.map((b) => (
                <div key={b.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <Text>{b.label}</Text>
                    <Text strong>
                      {b.entries.toLocaleString('vi-VN')} lượt ({b.sharePct}%)
                    </Text>
                  </div>
                  <Progress percent={b.sharePct} size="small" showInfo={false} strokeColor="#1677ff" />
                </div>
              ))}
            </div>
          </div>

          <div>
            <Text strong style={{ fontSize: 13 }}>
              <ClockCircleOutlined style={{ marginRight: 6 }} />
              Top 5 khung giờ lấp đầy cao nhất
            </Text>
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {topSlots.map((slot, idx) => {
                const rate = Number(slot.TyLeLapDayCaoNhat || 0);
                const isOver = rate >= 90;
                return (
                  <div
                    key={slot.KhungGio}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '4px 8px',
                      borderRadius: 6,
                      background: isOver ? '#fff1f0' : '#fafafa',
                    }}
                  >
                    <Space size="small">
                      <Tag color={idx === 0 ? 'volcano' : idx === 1 ? 'orange' : 'default'}>#{idx + 1}</Tag>
                      <Text strong>{slot.KhungGio}</Text>
                    </Space>
                    <Tag color={isOver ? 'error' : 'blue'}>
                      {rate.toFixed(1)}% ({slot.KhachCaoNhat} khách)
                    </Tag>
                  </div>
                );
              })}
            </div>
          </div>
        </Space>
      )}
    </Card>
  );
}
