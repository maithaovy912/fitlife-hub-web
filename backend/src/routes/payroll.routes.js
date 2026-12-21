const router = require('express').Router();
const { verifyToken, requireRoles } = require('../middlewares/auth');
const payroll = require('../controllers/payroll.controller');

router.use(verifyToken, requireRoles('Quản lý chi nhánh'));
router.get('/', payroll.list);
router.post('/commissions/calculate', payroll.calculate);
router.post('/generate', payroll.generate);
router.post('/approve', payroll.approve);
// SP15 chốt đồng thời hoa hồng và lương của HLV được chọn.
router.post('/commissions/approve', payroll.approveTrainer);

module.exports = router;
