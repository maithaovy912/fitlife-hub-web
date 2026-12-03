export const ROLE = {
  EMPLOYEE: 'ACT-NV',
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  CHAIN_MANAGER: 'Quản lý cấp cao',
};

export function hasAnyRole(user, allowedRoles = []) {
  if (!user) return false;
  if (!allowedRoles.length) return true;

  const role = user.chucVu ?? user.ChucVu ?? user.role;
  return allowedRoles.includes(ROLE.EMPLOYEE) ||
    allowedRoles.includes(role);
}
