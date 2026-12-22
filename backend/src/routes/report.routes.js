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

// F30: Báo cáo doanh thu theo chi nhánh (Quản lý chi nhánh & Quản lý cấp cao)
router.get('/revenue', requireRoles(...REPORT_ROLES), reportController.getBranchRevenue);

// F31: Báo cáo doanh thu toàn hệ thống (chỉ Quản lý cấp cao)
router.get('/revenue/system', requireRoles(ROLE_CHAIN_MANAGER), reportController.getSystemRevenue);

// F32: Báo cáo mật độ check-in & tỷ lệ lấp đầy theo khung giờ (Quản lý chi nhánh & Quản lý cấp cao)
router.get('/occupancy', requireRoles(...REPORT_ROLES), reportController.getOccupancyReport);

// Số khách hiện tại đang có mặt tại chi nhánh (phục vụ ô KPI trên tab Lấp đầy SCR-71)
router.get('/occupancy/live', requireRoles(...REPORT_ROLES), reportController.getLiveOccupancy);

// F33: Báo cáo sản phẩm & gói dịch vụ bán chạy
router.get('/best-sellers', requireRoles(...REPORT_ROLES), reportController.getBestSellers);

// F34: Báo cáo cảnh báo tồn kho thấp
router.get('/low-stock', requireRoles(...REPORT_ROLES), reportController.getLowStock);

// F35: Báo cáo hiệu suất huấn luyện viên
router.get('/trainer-performance', requireRoles(...REPORT_ROLES), reportController.getTrainerPerformance);

module.exports = router;
