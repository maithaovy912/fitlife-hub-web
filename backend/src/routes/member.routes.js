// MEM-01 – Route Hội viên.
// Mount trong app.js (do Lead): app.use('/api/members', require('./routes/member.routes'));
const router = require('express').Router();
const ctrl = require('../controllers/member.controller');
const { verifyToken, requireRoles } = require('../middlewares/auth');

// Giá trị role = ChucVu trong JWT (req.user.chucVu)
const XEM = ['Lễ tân', 'Nhân viên bán hàng', 'HLV', 'Quản lý chi nhánh'];
const GHI = ['Lễ tân', 'Quản lý chi nhánh'];

router.use(verifyToken);

// '/search' phải khai báo TRƯỚC '/:id'
router.get('/search', requireRoles(...XEM), ctrl.search);
router.post('/',      requireRoles(...GHI), ctrl.create);
router.get('/:id',    requireRoles(...XEM), ctrl.getById);
router.put('/:id',    requireRoles(...GHI), ctrl.update);

module.exports = router;