const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const invoiceController = require('../controllers/invoice.controller');

const router = express.Router();

// Phân quyền khớp CORE-02 & docs/dto-pt-pos.md (không cấp quyền cho 'Quản lý cấp cao')
const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

router.use(verifyToken);

// Hỗ trợ màn hình POS (SCR-62): danh mục gói + sản phẩm đang bán tại chi nhánh hiện tại
router.get(
  '/pos-catalog',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.getPosCatalog
);

// F29: Tra cứu danh sách hóa đơn theo chi nhánh (HOA_DON.MaCN)
router.get(
  '/',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  invoiceController.listInvoices
);

// F29: Chi tiết & in lại hóa đơn
router.get(
  '/:maHD',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.TRAINER, ROLES.BRANCH_MANAGER),
  invoiceController.getInvoiceById
);

// F27: Lập hóa đơn (SP11 - dbo.SP_HOADON_Lap)
router.post(
  '/',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.createInvoice
);

// F28: Thanh toán hóa đơn & trừ kho (SP12 - dbo.SP_HOADON_ThanhToanTruKho)
router.post(
  '/:maHD/pay',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.payInvoice
);

// Chặn hủy hóa đơn đã thanh toán / không hỗ trợ hủy hóa đơn trên Web
router.all(
  '/:maHD/cancel',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.rejectVoidInvoice
);

router.delete(
  '/:maHD',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  invoiceController.rejectVoidInvoice
);

module.exports = router;
