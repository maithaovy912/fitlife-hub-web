const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const reportController = require('../controllers/report.controller');

const router = express.Router();

const ROLE_BRANCH_MANAGER = 'Quản lý chi nhánh';
const ROLE_CHAIN_MANAGER = 'Quản lý cấp cao';

router.use(verifyToken);

// F30: Báo cáo doanh thu theo chi nhánh (Quản lý chi nhánh & Quản lý cấp cao)
router.get(
  '/revenue',
  requireRoles(ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER),
  reportController.getBranchRevenue
);

// F31: Báo cáo doanh thu toàn hệ thống (chỉ Quản lý cấp cao)
router.get(
  '/revenue/system',
  requireRoles(ROLE_CHAIN_MANAGER),
  reportController.getSystemRevenue
);

// F32: Báo cáo mật độ check-in & tỷ lệ lấp đầy theo khung giờ (Quản lý chi nhánh & Quản lý cấp cao)
router.get(
  '/occupancy',
  requireRoles(ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER),
  reportController.getOccupancyReport
);

// F33: Báo cáo sản phẩm & gói dịch vụ bán chạy (Quản lý chi nhánh & Quản lý cấp cao)
router.get(
  '/best-sellers',
  requireRoles(ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER),
  reportController.getBestSellers
);

// F34: Báo cáo cảnh báo tồn kho thấp (Quản lý chi nhánh & Quản lý cấp cao)
router.get(
  '/low-stock',
  requireRoles(ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER),
  reportController.getLowStock
);

// F35: Báo cáo hiệu suất huấn luyện viên (Quản lý chi nhánh & Quản lý cấp cao)
router.get(
  '/trainer-performance',
  requireRoles(ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER),
  reportController.getTrainerPerformance
);

module.exports = router;
