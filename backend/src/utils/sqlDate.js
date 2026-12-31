function pad2(n) {
  return String(n).padStart(2, '0');
}

// DATETIME2 lưu giờ địa phương. Đọc các trường UTC để giữ nguyên giờ SQL Server trả về.
function formatSqlDate(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}`;
  }
  return String(val).slice(0, 10);
}

function formatSqlDateTime(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return `${val.getUTCFullYear()}-${pad2(val.getUTCMonth() + 1)}-${pad2(val.getUTCDate())}T${pad2(val.getUTCHours())}:${pad2(val.getUTCMinutes())}:${pad2(val.getUTCSeconds())}`;
  }
  return String(val);
}

module.exports = { pad2, formatSqlDate, formatSqlDateTime };
