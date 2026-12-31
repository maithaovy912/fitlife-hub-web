import { DatePicker } from 'antd';
import dayjs from 'dayjs';

export default function CalendarDateInput({ value, onChange, min, style, ...props }) {
  return (
    <DatePicker
      {...props}
      style={{ width: '100%', ...style }}
      format="DD/MM/YYYY"
      placeholder="dd/mm/yyyy"
      value={value ? dayjs(value) : null}
      minDate={min ? dayjs(min) : undefined}
      onChange={(date) => onChange?.(date ? date.format('YYYY-MM-DD') : '')}
    />
  );
}
