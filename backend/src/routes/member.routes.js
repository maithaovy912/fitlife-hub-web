const router = require('express').Router();
const ctrl = require('../controllers/member.controller');
const { verifyToken, requireRoles } = require('../middlewares/auth');

const XEM = ['Lễ tân', 'Nhân viên bán hàng', 'HLV', 'Quản lý chi nhánh'];
const GHI = ['Lễ tân', 'Quản lý chi nhánh'];

router.use(verifyToken);

// Khai báo /search trước để Express không nhận 'search' làm mã hội viên.
router.get('/search', requireRoles(...XEM), ctrl.search);
router.post('/', requireRoles(...GHI), ctrl.create);
router.get('/:id', requireRoles(...XEM), ctrl.getById);
router.put('/:id', requireRoles(...GHI), ctrl.update);

module.exports = router;
