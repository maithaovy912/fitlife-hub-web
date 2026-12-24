const router = require('express').Router();
const { verifyToken, requireRoles } = require('../middlewares/auth');
const staff = require('../controllers/staff.controller');

const manager = requireRoles('Quản lý chi nhánh');
router.use(verifyToken);
router.get('/', manager, staff.list);
router.get('/transfer-options', manager, staff.options);
router.post('/', manager, staff.create);
router.get('/:id', staff.detail);
router.get('/:id/history', staff.history);
router.put('/:id', manager, staff.update);
router.post('/:id/transfer', manager, staff.transfer);

module.exports = router;
