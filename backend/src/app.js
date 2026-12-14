const express = require('express');
const cors = require('cors');
const latencyMiddleware = require('./middlewares/latency');
const errorHandler = require('./middlewares/errorHandler');
const { getPool } = require('./config/db');
const { sendSuccess, sendError } = require('./utils/response');

const app = express();

app.use(cors());
app.use(express.json());
app.use(latencyMiddleware);

// Endpoint kiểm tra server & kết nối SQL Server
app.get('/api/health', async (req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query('SELECT 1 AS ok, DB_NAME() AS dbName, GETDATE() AS serverTime');
    return sendSuccess(req, res, result.recordset[0], 'Server & SQL Server hoạt động bình thường');
  } catch (err) {
    return next(err);
  }
});

// TODO: Các thành viên sẽ gắn route phân hệ vào đây sau khi merge
// app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/reports', require('./routes/report.routes'));

app.use((req, res) => {
  return sendError(req, res, `Không tìm thấy đường dẫn: ${req.method} ${req.originalUrl}`, 404);
});

app.use(errorHandler);

module.exports = app;