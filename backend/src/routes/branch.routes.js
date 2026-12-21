const router = require('express').Router();
const { verifyToken, requireRoles } = require('../middlewares/auth');
const branch = require('../controllers/branch.controller');

const manager = [verifyToken, requireRoles('Quản lý chi nhánh')];

router.get('/:maCN', ...manager, branch.getBranch);
router.put('/:maCN', ...manager, branch.updateBranch);
router.post('/:maCN/gates', ...manager, branch.addGate);
router.put('/:maCN/gates/:maCua', ...manager, branch.renameGate);

module.exports = router;
