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

// F16: Tra cứu lịch trống & danh sách buổi tập PT
router.get(
  '/schedule',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.getSchedule
);

router.get(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.listBookings
);

// F17: Đặt lịch hẹn PT (chống Overbooking)
router.post(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.bookPT
);

// F18: Hủy lịch hẹn PT
router.patch(
  '/bookings/:maLH/cancel',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.cancelPT
);

// F19: Xác nhận hoàn thành buổi PT
router.patch(
  '/bookings/:maLH/complete',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.completePT
);

// F20: Đánh giá buổi tập / HLV
router.post(
  '/bookings/:maLH/review',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER, ROLES.CHAIN_MANAGER),
  ptController.reviewPT
);

module.exports = router;
