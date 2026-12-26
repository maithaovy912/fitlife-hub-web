const express = require('express');
const cors = require('cors');
const latencyMiddleware = require('./middlewares/latency');
const errorHandler = require('./middlewares/errorHandler');
const { sql, getPool, databaseName } = require('./config/db');
const { sendSuccess, sendError } = require('./utils/response');

const app = express();

app.use(cors());
app.use(express.json());
app.use(latencyMiddleware);

// Endpoint kiểm tra server & kết nối SQL Server
app.get('/api/health', async (req, res) => {
  try {
    const pool = await getPool();
    const { recordset: [health] } = await pool.request()
      .input('DatabaseName', sql.NVarChar(128), databaseName)
      .query(`
        SELECT DB_NAME() AS dbName, GETDATE() AS serverTime,
          CASE WHEN DB_ID() = DB_ID(@DatabaseName) AND OBJECT_ID('dbo.TAI_KHOAN', 'U') IS NOT NULL
            THEN 1 ELSE 0 END AS ok`);
    if (!health.ok) {
      return sendError(req, res, 'Cơ sở dữ liệu đã cấu hình chưa sẵn sàng cho FitLife Hub.', 503, health);
    }
    return sendSuccess(req, res, health, 'Server & SQL Server hoạt động bình thường');
  } catch {
    return sendError(req, res, 'Không thể kết nối cơ sở dữ liệu đã cấu hình.', 503);
  }
});

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/branches', require('./routes/branch.routes'));
app.use('/api/staff', require('./routes/staff.routes'));
app.use('/api/payroll', require('./routes/payroll.routes'));

app.use('/api/members', require('./routes/member.routes'));
app.use('/api/pt', require('./routes/pt.routes'));
app.use('/api/inventory', require('./routes/inventory.routes'));
app.use('/api/invoices', require('./routes/invoice.routes'));
app.use('/api/reports', require('./routes/report.routes'));
app.use('/api', require('./routes/package.routes'));
app.use('/api', require('./routes/kiosk.routes'));

app.use((req, res) => {
  return sendError(req, res, `Không tìm thấy đường dẫn: ${req.method} ${req.originalUrl}`, 404);
});

app.use(errorHandler);

module.exports = app;
