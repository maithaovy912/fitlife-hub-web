const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const inventoryController = require('../controllers/inventory.controller');

const router = express.Router();

const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

router.use(verifyToken);

router.get(
  '/products',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  inventoryController.listProducts
);

router.post(
  '/products',
  requireRoles(ROLES.BRANCH_MANAGER),
  inventoryController.createProduct
);

router.put(
  '/products/:maSP',
  requireRoles(ROLES.BRANCH_MANAGER),
  inventoryController.updateProduct
);

router.get(
  '/stock',
  requireRoles(ROLES.RECEPTIONIST, ROLES.SALES, ROLES.BRANCH_MANAGER),
  inventoryController.listStock
);

router.post(
  '/stock',
  requireRoles(ROLES.SALES, ROLES.BRANCH_MANAGER),
  inventoryController.createBranchStock
);

router.patch(
  '/stock/:maCN/:maSP',
  requireRoles(ROLES.SALES, ROLES.BRANCH_MANAGER),
  inventoryController.updateStock
);

module.exports = router;
