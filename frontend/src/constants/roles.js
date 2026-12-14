export const ROLE = {
  RECEPTIONIST: 'Lễ tân',
  SALES: 'Nhân viên bán hàng',
  TRAINER: 'HLV',
  BRANCH_MANAGER: 'Quản lý chi nhánh',
  CHAIN_MANAGER: 'Quản lý cấp cao',
};

export const EMPLOYEE_ROLES = [
  ROLE.RECEPTIONIST,
  ROLE.SALES,
  ROLE.TRAINER,
  ROLE.BRANCH_MANAGER,
];
export const ALL_ROLES = [...EMPLOYEE_ROLES, ROLE.CHAIN_MANAGER];

// Menu và route dùng chung quyền.
export const ACCESS = {
  dashboard: ALL_ROLES,
  branches: [ROLE.BRANCH_MANAGER],
  staff: EMPLOYEE_ROLES,
  payroll: [ROLE.BRANCH_MANAGER],
  memberRead: EMPLOYEE_ROLES,
  memberWrite: [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER],
  packages: [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER],
  pt: [ROLE.RECEPTIONIST, ROLE.TRAINER, ROLE.BRANCH_MANAGER],
  kiosk: [ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER],
  inventory: [ROLE.SALES, ROLE.BRANCH_MANAGER],
  pos: [ROLE.SALES, ROLE.RECEPTIONIST, ROLE.BRANCH_MANAGER],
  invoices: EMPLOYEE_ROLES,
  reports: [ROLE.BRANCH_MANAGER, ROLE.CHAIN_MANAGER],
};

export function hasAnyRole(user, allowedRoles = ALL_ROLES) {
  const role = user?.chucVu ?? user?.ChucVu ?? user?.role;
  return ALL_ROLES.includes(role) && allowedRoles.includes(role);
}
