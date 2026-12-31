const test = require('node:test');
const assert = require('node:assert/strict');
const { formatSqlDate, formatSqlDateTime } = require('../src/utils/sqlDate');
const { escapeLikePattern } = require('../src/utils/sqlLike');
const { createHttpError, fail } = require('../src/utils/httpError');

test('DATETIME2 giữ nguyên ngày và giờ sát nửa đêm, bỏ mili giây', () => {
  const date = new Date('2024-02-29T23:04:05.987Z');
  assert.equal(formatSqlDate(date), '2024-02-29');
  assert.equal(formatSqlDateTime(date), '2024-02-29T23:04:05');
  assert.equal(formatSqlDate('2024-02-29 18:00'), '2024-02-29');
  assert.equal(formatSqlDateTime('2024-02-29 18:00'), '2024-02-29 18:00');
  assert.equal(formatSqlDate(null), null);
  assert.equal(formatSqlDateTime(''), null);
});

test('Tìm kiếm giữ nguyên chữ tiếng Việt và khớp ký tự đặc biệt của LIKE', () => {
  assert.equal(escapeLikePattern('Gói_[1] 10%'), 'Gói[_][[]1] 10[%]');
  assert.equal(escapeLikePattern('HV00001234'), 'HV00001234');
});

test('Lỗi HTTP và lỗi nghiệp vụ giữ đúng trường trạng thái và dữ liệu', () => {
  const data = { code: 'VERSION_CONFLICT' };
  const err = createHttpError(409, 'Xung đột', data);
  assert.equal(err.statusCode, 409);
  assert.equal(err.data, data);
  assert.equal(Object.hasOwn(createHttpError(400, 'Thiếu mã'), 'data'), false);
  assert.throws(() => fail(403, 'Từ chối'), { status: 403, message: 'Từ chối', data: null });
});
