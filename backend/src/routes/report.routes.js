const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const reportController = require('../controllers/report.controller');

const router = express.Router();

const ROLE_BRANCH_MANAGER = 'Quản lý chi nhánh';
const ROLE_CHAIN_MANAGER = 'Quản lý cấp cao';
const REPORT_ROLES = [ROLE_BRANCH_MANAGER, ROLE_CHAIN_MANAGER];

router.use(verifyToken);

router.get('/branches', requireRoles(...REPORT_ROLES), reportController.listReportBranches);

router.get('/revenue', requireRoles(...REPORT_ROLES), reportController.getBranchRevenue);

router.get('/revenue/system', requireRoles(ROLE_CHAIN_MANAGER), reportController.getSystemRevenue);

router.get('/occupancy', requireRoles(...REPORT_ROLES), reportController.getOccupancyReport);

router.get('/occupancy/live', requireRoles(...REPORT_ROLES), reportController.getLiveOccupancy);

router.get('/best-sellers', requireRoles(...REPORT_ROLES), reportController.getBestSellers);

router.get('/low-stock', requireRoles(...REPORT_ROLES), reportController.getLowStock);

router.get('/trainer-performance', requireRoles(...REPORT_ROLES), reportController.getTrainerPerformance);

module.exports = router;
