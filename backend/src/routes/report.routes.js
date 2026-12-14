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

module.exports = router;
