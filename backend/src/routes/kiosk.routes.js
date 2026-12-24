// F21–F25 – Kiosk check-in/check-out và số khách hiện tại.
const router = require('express').Router();
const ctrl = require('../controllers/kiosk.controller');
const { verifyToken, requireRoles } = require('../middlewares/auth');

const KIOSK_ROLES = ['Lễ tân', 'Quản lý chi nhánh'];
const OCCUPANCY_ROLES = ['Lễ tân', 'Quản lý chi nhánh'];

router.get('/kiosk/gates', verifyToken, requireRoles(...KIOSK_ROLES), ctrl.listGates);
router.post('/kiosk/checkin', verifyToken, requireRoles(...KIOSK_ROLES), ctrl.checkIn);
router.post('/kiosk/checkout', verifyToken, requireRoles(...KIOSK_ROLES), ctrl.checkOut);
router.get('/branches/:maCN/occupancy', verifyToken, requireRoles(...OCCUPANCY_ROLES), ctrl.getOccupancy);

module.exports = router;
