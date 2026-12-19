import { describe, expect, it } from 'vitest';
import {
  PermissionCode,
  ROLE_PERMISSIONS,
  RoleCode,
  canAccessAllSalaries,
  formatMinorUnitsToDecimal,
  parseDecimalToMinorUnits,
  sumMinorUnits,
} from './index.js';

describe('shared RBAC and salary segregation', () => {
  it('ensures ADMIN does not have unrestricted salary access by default', () => {
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.ADMIN])).toBe(false);
    expect(ROLE_PERMISSIONS[RoleCode.ADMIN]).not.toContain(PermissionCode.PAYROLL_COMPENSATION_READ);
  });

  it('ensures MANAGER cannot read all salaries or finalize payroll', () => {
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.MANAGER])).toBe(false);
    expect(ROLE_PERMISSIONS[RoleCode.MANAGER]).not.toContain(PermissionCode.PAYROLL_RUN_FINALIZE);
  });

  it('grants PAYROLL_SPECIALIST explicit payroll & compensation permissions', () => {
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.PAYROLL_SPECIALIST])).toBe(true);
    expect(ROLE_PERMISSIONS[RoleCode.PAYROLL_SPECIALIST]).toContain(PermissionCode.PAYROLL_EXPORT_MOCK);
  });

  it('grants EMPLOYEE only self-service permissions', () => {
    const perms = ROLE_PERMISSIONS[RoleCode.EMPLOYEE];
    expect(perms).toContain(PermissionCode.SELF_PAYSLIP_READ);
    expect(perms).not.toContain(PermissionCode.HR_EMPLOYEE_READ);
    expect(perms).not.toContain(PermissionCode.TEAM_LEAVE_APPROVE);
  });
});

describe('exact integer minor-unit money math', () => {
  it('parses and formats decimals without floating point errors', () => {
    const a = parseDecimalToMinorUnits('0.10');
    const b = parseDecimalToMinorUnits('0.20');
    expect(formatMinorUnitsToDecimal(sumMinorUnits([a, b]))).toBe('0.30');
  });

  it('rounds half up deterministically', () => {
    expect(formatMinorUnitsToDecimal(parseDecimalToMinorUnits('1234.565'))).toBe('1234.57');
    expect(formatMinorUnitsToDecimal(parseDecimalToMinorUnits('1234.564'))).toBe('1234.56');
  });
});
