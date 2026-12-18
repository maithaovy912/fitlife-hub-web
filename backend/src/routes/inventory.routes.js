const express = require('express');
const { verifyToken, requireRoles } = require('../middlewares/auth');
const inventoryController = require('../controllers/inventory.controller');

const router = express.Router();

// Phân quyền khớp CORE-02 & docs/dto-pt-pos.md (không cấp quyền cho 'Quản lý cấp cao')
const ROLES = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
};

router.use(verifyToken);

// F26: Danh mục sản phẩm (SAN_PHAM)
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

// F39: Tồn kho chi nhánh (TON_KHO)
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
