const wholeDong = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });

export function formatDongAmount(value) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
  return wholeDong.format(value);
}

export function formatVnd(value) {
  const amount = formatDongAmount(value);
  return amount === '—' ? amount : `${amount} ₫`;
}

// SQL timestamps here represent local wall-clock time. Keep the supplied calendar day.
export function formatDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

export function formatDateTime(value) {
  const date = formatDate(value);
  const time = /[T ](\d{2}:\d{2}(?::\d{2})?)/.exec(value ?? '');
  return date !== '—' && time ? `${date} ${time[1]}` : date;
}
