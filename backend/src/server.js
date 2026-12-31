require('dotenv').config();
const app = require('./app');
const { getPool } = require('./config/db');

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await getPool();
  } catch (err) {
    console.warn('Chưa kết nối được SQL Server lúc khởi động:', err.code || err.name);
  }

  app.listen(PORT, () => {
    console.info(`FitLife Hub Backend đang chạy tại http://localhost:${PORT}`);
  });
}

startServer();
