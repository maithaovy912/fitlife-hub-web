import dayjs from 'dayjs';

export function getDefaultDateRange() {
  return [dayjs().startOf('month'), dayjs()];
}
