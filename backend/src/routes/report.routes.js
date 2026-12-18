const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const reportController = require('../controllers/report.controller');

const router = express.Router();

const ROLE_BRANCH_MANAGER = 'Quản lý chi nhánh';
const ROLE_CHAIN_MANAGER = 'Quản lý cấp cao';
const REPORT_ROLES = [ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER];

router.use(verifyToken);

// Danh sách chi nhánh phục vụ bộ lọc giao diện báo cáo (QLCN chỉ thấy chi nhánh mình, QLCC thấy toàn chuỗi)
router.get('/branches', requireRoles(...REPORT_ROLES), reportController.listReportBranches);

// F33: Báo cáo sản phẩm & gói dịch vụ bán chạy
router.get('/best-sellers', requireRoles(...REPORT_ROLES), reportController.getBestSellers);

// F34: Báo cáo cảnh báo tồn kho thấp
router.get('/low-stock', requireRoles(...REPORT_ROLES), reportController.getLowStock);

// F35: Báo cáo hiệu suất huấn luyện viên
router.get('/trainer-performance', requireRoles(...REPORT_ROLES), reportController.getTrainerPerformance);

module.exports = router;
