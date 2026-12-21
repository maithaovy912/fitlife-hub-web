// F12–F15 – Danh mục gói và đăng ký gói.
const router = require('express').Router();
const ctrl = require('../controllers/package.controller');
const { verifyToken, requireRoles } = require('../middlewares/auth');

const XEM_GOI = ['Lễ tân', 'Quản lý chi nhánh'];
const GHI_GOI = ['Quản lý chi nhánh'];
const GIAO_DICH_GOI = ['Lễ tân', 'Quản lý chi nhánh'];

router.get('/packages', verifyToken, requireRoles(...XEM_GOI), ctrl.listPackages);
router.get('/packages/:id', verifyToken, requireRoles(...XEM_GOI), ctrl.getPackageById);
router.post('/packages', verifyToken, requireRoles(...GHI_GOI), ctrl.createPackage);
router.put('/packages/:id', verifyToken, requireRoles(...GHI_GOI), ctrl.updatePackage);

router.get('/subscriptions', verifyToken, requireRoles(...XEM_GOI), ctrl.listSubscriptions);
router.post('/subscriptions/activate', verifyToken, requireRoles(...GIAO_DICH_GOI), ctrl.activateSubscription);
router.post('/subscriptions/renew', verifyToken, requireRoles(...GIAO_DICH_GOI), ctrl.renewSubscription);

module.exports = router;
