const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const ptController = require('../controllers/pt.controller');

const router = express.Router();

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

router.use(verifyToken);

router.get(
  '/schedule',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  ptController.getSchedule
);

router.get(
  '/trainers/:maHLV/schedule',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  ptController.getSchedule
);

router.get(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  ptController.listBookings
);

router.get(
  '/member-packages/:maHV',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER),
  ptController.getMemberPTPackages
);

router.post(
  '/bookings',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER),
  ptController.bookPT
);

router.patch(
  '/bookings/:maLH/cancel',
  requireRoles(ROLES.RECEPTIONIST, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  ptController.cancelPT
);

router.patch(
  '/bookings/:maLH/complete',
  requireRoles(ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  ptController.completePT
);

router.post(
  '/bookings/:maLH/review',
  requireRoles(ROLES.RECEPTIONIST, ROLES.BRANCH_MANAGER),
  ptController.reviewPT
);

module.exports = router;
