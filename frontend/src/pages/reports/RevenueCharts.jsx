import { formatVnd, formatDate } from '../../utils/displayFormat';
import { useMemo, useState } from 'react';
import { Card, Empty, Segmented, Space, Tag, Tooltip, Typography } from 'antd';
import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  BarChartOutlined,
  LineChartOutlined,
  PieChartOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

const DONUT_COLORS = ['#1677ff', '#13c2c2', '#722ed1', '#fa8c16', '#52c41a', '#eb2f96'];

export function RevenueTrendChart({ data = [], loading = false }) {
  const [chartType, setChartType] = useState('area');
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const enriched = useMemo(() => {
    return data.map((row, idx) => {
      const value = Number(row.DoanhThu || 0);
      const prev = idx > 0 ? Number(data[idx - 1].DoanhThu || 0) : null;
      const pctChange = prev !== null && prev > 0 ? ((value - prev) / prev) * 100 : null;
      return {
        ...row,
        value,
        invoices: Number(row.SoHoaDon || 0),
        pctChange,
      };
    });
  }, [data]);

  const stats = useMemo(() => {
    if (!enriched.length) {
      return { maxVal: 0, avgVal: 0, overallPct: null };
    }
    const maxVal = Math.max(...enriched.map((d) => d.value), 1);
    const total = enriched.reduce((s, d) => s + d.value, 0);
    const avgVal = total / enriched.length;
    const first = enriched[0].value;
    const last = enriched[enriched.length - 1].value;
    const overallPct = enriched.length >= 2 && first > 0 ? ((last - first) / first) * 100 : null;
    return { maxVal, avgVal, overallPct };
  }, [enriched]);

  const width = 760;
  const height = 270;
  const pad = {
    top: 22,
    right: 36,
    bottom: 38,
    left: Math.max(68, formatVnd(stats.maxVal * 1.15).length * 7 + 12),
  };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const yMax = stats.maxVal > 0 ? stats.maxVal * 1.15 : 100;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    ratio,
    value: yMax * ratio,
    y: pad.top + plotH * (1 - ratio),
  }));

  const count = enriched.length;
  const slotW = count > 0 ? plotW / count : plotW;
  const barW = Math.min(34, Math.max(8, slotW * 0.56));

  const points = enriched.map((d, idx) => {
    const x = count === 1 ? pad.left + plotW / 2 : pad.left + slotW * idx + slotW / 2;
    const y = pad.top + plotH - (d.value / yMax) * plotH;
    return { ...d, x, y, idx };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length >= 2
      ? `M ${points[0].x} ${pad.top + plotH} L ${points
          .map((p) => `${p.x} ${p.y}`)
          .join(' L ')} L ${points[points.length - 1].x} ${pad.top + plotH} Z`
      : '';
  const avgY = pad.top + plotH - (stats.avgVal / yMax) * plotH;
  const xLabelStep = Math.max(1, Math.ceil(count / 5));

  return (
    <Card
      size="small"
      loading={loading}
      title={
        <Space wrap>
          <span>Biểu đồ xu hướng doanh thu theo kỳ</span>
          {stats.overallPct !== null && (
            <Tag
              color={stats.overallPct >= 0 ? 'success' : 'error'}
              icon={stats.overallPct >= 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
            >
              {stats.overallPct >= 0 ? '+' : ''}
              {stats.overallPct.toFixed(1)}% (kỳ cuối so với kỳ đầu)
            </Tag>
          )}
        </Space>
      }
      extra={
        <Segmented
          size="small"
          value={chartType}
          onChange={setChartType}
          options={[
            { value: 'area', icon: <LineChartOutlined />, label: 'Đường' },
            { value: 'bar', icon: <BarChartOutlined />, label: 'Cột' },
          ]}
        />
      }
    >
      {!enriched.length ? (
        <Empty description="Chưa có dữ liệu doanh thu để vẽ biểu đồ" />
      ) : (
        <div style={{ width: '100%', overflowX: 'auto' }}>
          <svg
            viewBox={`0 0 ${width} ${height}`}
            style={{ width: '100%', minWidth: 480, height: 'auto', display: 'block' }}
            role="img"
            aria-label="Biểu đồ xu hướng doanh thu theo kỳ"
          >
            <defs>
              <linearGradient id="revenueAreaGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1677ff" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#1677ff" stopOpacity="0.02" />
              </linearGradient>
            </defs>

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
                  {formatVnd(t.value)}
                </text>
              </g>
            ))}

            {stats.avgVal > 0 && (
              <g>
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={avgY}
                  y2={avgY}
                  stroke="#fa8c16"
                  strokeWidth="1.2"
                  strokeDasharray="6 4"
                />
                <text
                  x={width - pad.right - 2}
                  y={avgY - 5}
                  textAnchor="end"
                  fontSize="11.5"
                  fill="#d46b08"
                  fontWeight="600"
                >
                  TB: {formatVnd(stats.avgVal)}
                </text>
              </g>
            )}

            {chartType === 'area' && (
              <>
                {areaPath && <path d={areaPath} fill="url(#revenueAreaGradient)" />}
                {points.length >= 2 && (
                  <polyline
                    fill="none"
                    stroke="#1677ff"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={polylinePoints}
                  />
                )}
              </>
            )}

            {points.map((p) => {
              const isHovered = hoveredIdx === p.idx;
              const isUp = p.pctChange === null ? true : p.pctChange >= 0;
              const barH = Math.max(2, pad.top + plotH - p.y);
              const tooltipContent = (
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Kỳ: {formatDate(p.KyBatDau)}</div>
                  <div>
                    Doanh thu: <strong>{formatVnd(p.value)}</strong>
                  </div>
                  <div>
                    Số hóa đơn: <strong>{p.invoices}</strong>
                  </div>
                  {p.pctChange !== null && (
                    <div style={{ color: isUp ? '#95de64' : '#ff7875', marginTop: 2 }}>
                      So với kỳ trước: {isUp ? '▲ +' : '▼ '}
                      {p.pctChange.toFixed(1)}%
                    </div>
                  )}
                </div>
              );

              return (
                <Tooltip key={p.KyBatDau} title={tooltipContent}>
                  <g
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredIdx(p.idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <rect
                      x={p.x - slotW / 2}
                      y={pad.top}
                      width={slotW}
                      height={plotH}
                      fill={isHovered ? 'rgba(22, 119, 255, 0.05)' : 'transparent'}
                    />

                    {chartType === 'bar' ? (
                      <rect
                        x={p.x - barW / 2}
                        y={p.y}
                        width={barW}
                        height={barH}
                        rx={4}
                        fill={
                          isHovered
                            ? '#0958d9'
                            : p.pctChange !== null && p.pctChange < 0
                              ? '#ff7875'
                              : '#1677ff'
                        }
                      />
                    ) : (
                      <>
                        {isHovered && (
                          <line
                            x1={p.x}
                            x2={p.x}
                            y1={pad.top}
                            y2={pad.top + plotH}
                            stroke="#91caff"
                            strokeDasharray="3 3"
                          />
                        )}
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={isHovered ? 6 : count <= 15 ? 4 : 3}
                          fill="#ffffff"
                          stroke={p.pctChange !== null && p.pctChange < 0 ? '#ff4d4f' : '#1677ff'}
                          strokeWidth={isHovered ? 3 : 2.2}
                        />
                      </>
                    )}
                  </g>
                </Tooltip>
              );
            })}

            {points.map((p) => {
              const showLabel =
                p.idx === count - 1 || (p.idx % xLabelStep === 0 && count - 1 - p.idx >= xLabelStep);
              if (!showLabel) return null;
              return (
                <text
                  key={`x-${p.KyBatDau}`}
                  x={p.x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="12"
                  fill={hoveredIdx === p.idx ? '#1677ff' : '#595959'}
                  fontWeight={hoveredIdx === p.idx ? '600' : '400'}
                >
                  {formatDate(p.KyBatDau)}
                </text>
              );
            })}
          </svg>
          <div
            style={{
              marginTop: 4,
              display: 'flex',
              gap: 16,
              flexWrap: 'wrap',
              fontSize: 13,
              color: '#595959',
            }}
          >
            <span>
              <span
                style={{
                  display: 'inline-block',
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: '#1677ff',
                  marginRight: 6,
                }}
              />
              Tăng / ổn định so với kỳ trước
            </span>
            <span>
              <span
                style={{
                  display: 'inline-block',
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: '#ff4d4f',
                  marginRight: 6,
                }}
              />
              Giảm so với kỳ trước
            </span>
            <span>
              <span
                style={{
                  display: 'inline-block',
                  width: 14,
                  borderTop: '2px dashed #fa8c16',
                  verticalAlign: 'middle',
                  marginRight: 6,
                }}
              />
              Mức trung bình các kỳ
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}

export function PaymentMixDonutChart({ data = [], loading = false }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const slices = useMemo(() => {
    const total = data.reduce((sum, item) => sum + Number(item.DoanhThu || 0), 0);
    if (total <= 0) return { total: 0, items: [] };
    let cumulative = 0;
    const items = data.map((item, idx) => {
      const value = Number(item.DoanhThu || 0);
      const pct = (value / total) * 100;
      const startPct = cumulative;
      cumulative += pct;
      return {
        label: item.HinhThucThanhToan || 'Chưa rõ',
        invoices: Number(item.SoHoaDon || 0),
        value,
        pct,
        startPct,
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      };
    });
    return { total, items };
  }, [data]);

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const activeSlice = hoveredIdx !== null ? slices.items[hoveredIdx] : null;

  return (
    <Card
      size="small"
      loading={loading}
      title={
        <Space>
          <PieChartOutlined />
          <span>Cơ cấu hình thức thanh toán</span>
        </Space>
      }
      style={{ height: '100%' }}
    >
      {!slices.items.length ? (
        <Empty description="Chưa có dữ liệu thanh toán" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <svg
            viewBox="0 0 180 180"
            style={{ width: 176, height: 176 }}
            role="img"
            aria-label="Biểu đồ cơ cấu thanh toán"
          >
            <circle cx="90" cy="90" r={radius} fill="none" stroke="#f5f5f5" strokeWidth="22" />
            {slices.items.map((s, idx) => {
              const dashLen = (s.pct / 100) * circumference;
              const dashOffset = -(s.startPct / 100) * circumference;
              const isHovered = hoveredIdx === idx;
              return (
                <Tooltip
                  key={s.label}
                  title={`${s.label}: ${formatVnd(s.value)} (${s.pct.toFixed(1)}% · ${s.invoices} HĐ)`}
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={isHovered ? 26 : 22}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 90 90)"
                    style={{ cursor: 'pointer', transition: 'stroke-width 0.15s ease' }}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                </Tooltip>
              );
            })}
            <text x="90" y="84" textAnchor="middle" fontSize="12" fill="#8c8c8c">
              {activeSlice ? activeSlice.label : 'Tổng doanh thu'}
            </text>
            <text
              x="90"
              y="103"
              textAnchor="middle"
              fontSize={activeSlice ? 14 : Math.min(14, 140 / formatVnd(slices.total).length)}
              fontWeight="700"
              fill="#141414"
            >
              {activeSlice ? `${activeSlice.pct.toFixed(1)}%` : formatVnd(slices.total)}
            </text>
          </svg>

          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {slices.items.map((s, idx) => (
              <div
                key={s.label}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '4px 8px',
                  borderRadius: 6,
                  background: hoveredIdx === idx ? '#f0f5ff' : 'transparent',
                  cursor: 'pointer',
                }}
              >
                <Space size="small">
                  <span
                    style={{
                      display: 'inline-block',
                      width: 10,
                      height: 10,
                      borderRadius: 3,
                      background: s.color,
                    }}
                  />
                  <Text strong={hoveredIdx === idx}>{s.label}</Text>
                  <Text type="secondary" style={{ fontSize: 13 }}>
                    ({s.invoices} HĐ)
                  </Text>
                </Space>
                <Space size="small">
                  <Text strong>{s.pct.toFixed(1)}%</Text>
                </Space>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export function SystemBranchBarChart({ data = [], loading = false }) {
  const maxRevenue = useMemo(() => {
    return Math.max(...data.map((r) => Number(r.DoanhThu || 0)), 1);
  }, [data]);

  return (
    <Card size="small" loading={loading} title="Biểu đồ so sánh doanh thu giữa các chi nhánh">
      {!data.length ? (
        <Empty description="Chưa có dữ liệu chi nhánh" />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {data.map((row) => {
            const rev = Number(row.DoanhThu || 0);
            const widthPct = Math.max(rev > 0 ? 2 : 0, (rev / maxRevenue) * 100);
            const barColor =
              row.Hang === 1
                ? '#faad14'
                : row.Hang === 2
                  ? '#1677ff'
                  : row.Hang === 3
                    ? '#fa541c'
                    : '#69b1ff';

            return (
              <Tooltip
                key={row.MaCN}
                title={`${row.MaCN} - ${row.TenCN}: ${formatVnd(rev)} (${Number(row.TyTrong || 0).toFixed(2)}% · ${row.SoHoaDon} HĐ)`}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '175px 1fr 145px',
                    alignItems: 'center',
                    gap: 12,
                    cursor: 'default',
                  }}
                >
                  <Text ellipsis style={{ fontWeight: row.Hang <= 3 ? 600 : 400 }}>
                    <Tag
                      color={
                        row.Hang === 1
                          ? 'gold'
                          : row.Hang === 2
                            ? 'blue'
                            : row.Hang === 3
                              ? 'volcano'
                              : 'default'
                      }
                    >
                      #{row.Hang}
                    </Tag>
                    {row.MaCN}
                  </Text>
                  <div
                    style={{
                      height: 18,
                      background: '#f5f5f5',
                      borderRadius: 9,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${widthPct}%`,
                        height: '100%',
                        background: barColor,
                        borderRadius: 9,
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                  <Text strong style={{ textAlign: 'right', fontSize: 14 }}>
                    {formatVnd(rev)} ({Number(row.TyTrong || 0).toFixed(1)}%)
                  </Text>
                </div>
              </Tooltip>
            );
          })}
        </div>
      )}
    </Card>
  );
}
