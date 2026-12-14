const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const ptController = require('../controllers/pt.controller');

const router = express.Router();

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  CHAIN_MANAGER: 'Quản lý cấp cao',
};

router.use(verifyToken);

// F16: Tra cứu lịch trống & lịch đã đặt của HLV tại chi nhánh
router.get(
  '/schedule',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.getSchedule
);

// Alias khớp mẫu GET /trainers/:maHLV/schedule
router.get(
  '/trainers/:maHLV/schedule',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.getSchedule
);

// Danh sách lịch hẹn PT (SCR-41, SCR-42)
router.get(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.listBookings
);

// Tra gói PT 1-1 đang hiệu lực của hội viên để chọn nhanh khi đặt lịch (SCR-41)
router.get(
  '/member-packages/:maHV',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.getMemberPTPackages
);

// F17: Đặt lịch hẹn PT (SP06 - dbo.SP_LICHHEN_DatLich)
router.post(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.bookPT
);

// F18: Hủy lịch hẹn PT (SP07 - dbo.SP_LICHHEN_HuyLich)
router.patch(
  '/bookings/:maLH/cancel',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.cancelPT
);

// F19: Xác nhận hoàn thành buổi tập PT (SP08 - dbo.SP_LICHHEN_XacNhanHoanThanh)
// Chỉ HLV phụ trách hoặc Quản lý chi nhánh / Quản lý cấp cao được xác nhận
router.patch(
  '/bookings/:maLH/complete',
  requireRoles(ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.completePT
);

// F20: Đánh giá buổi tập / HLV (1-5 sao, tối đa 1 lần)
router.post(
  '/bookings/:maLH/review',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.reviewPT
);

module.exports = router;
