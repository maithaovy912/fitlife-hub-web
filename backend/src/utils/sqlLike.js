// LIKE của SQL Server dùng dấu ngoặc vuông để khớp ký tự đại diện theo nghĩa đen.
function escapeLikePattern(value) {
  return value.replace(/[%_[]/g, (char) => '[' + char + ']');
}

module.exports = { escapeLikePattern };
