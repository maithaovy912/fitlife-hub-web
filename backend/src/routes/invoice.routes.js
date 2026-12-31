const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const invoiceController = require('../controllers/invoice.controller');

const router = express.Router();

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

router.use(verifyToken);

router.get(
  '/pos-catalog',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.getPosCatalog,
);

router.get(
  '/',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  invoiceController.listInvoices,
);

router.get(
  '/:maHD',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  invoiceController.getInvoiceById,
);

router.post(
  '/',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.createInvoice,
);

router.post(
  '/:maHD/pay',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.payInvoice,
);

router.all(
  '/:maHD/cancel',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.rejectVoidInvoice,
);

router.delete(
  '/:maHD',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.rejectVoidInvoice,
);

module.exports = router;
