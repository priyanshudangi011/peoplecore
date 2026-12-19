import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from './app.js';
import { validatePayrollResultIntegrity } from './lib/pythonClients.js';
import { computeRequestedDays } from './services/leave.service.js';

const app = createApp();

describe('PeopleCore API smoke & domain contracts', () => {
  it('returns healthy status from /health', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('peoplecore-api');
  });

  it('exposes Prometheus metrics at /metrics', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('peoplecore_http_requests_total');
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/v1/dashboard');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects unauthenticated payroll execution', async () => {
    const res = await request(app).post('/api/v1/payroll/runs/execute').send({});
    expect(res.status).toBe(401);
  });

  it('computes working days accurately excluding weekends and handling half-days', () => {
    // 2026-12-28 (Mon) to 2026-12-29 (Tue) = 2 working days
    expect(computeRequestedDays('2026-12-28', '2026-12-29', false)).toBe(2);
    // 2026-12-25 (Fri) to 2026-12-28 (Mon) = 2 working days (excludes Sat/Sun)
    expect(computeRequestedDays('2026-12-25', '2026-12-28', false)).toBe(2);
    // Half day
    expect(computeRequestedDays('2026-12-28', '2026-12-28', true)).toBe(0.5);
  });

  it('validates payroll reconciliation strictly with BigInt minor units', () => {
    expect(() =>
      validatePayrollResultIntegrity({
        organization_id: 'org-1',
        period_year: 2026,
        period_month: 12,
        calendar_days: 31,
        currency: 'INR',
        rule_version_code: 'EDU-RULE-2026-V1',
        input_snapshot_hash: 'abc',
        employee_count: 1,
        total_gross: '100.00',
        total_deductions: '10.00',
        total_net: '90.00',
        disclaimer: 'edu',
        entries: [
          {
            employee_id: 'e1',
            employee_code: 'PC-1',
            basic_salary: '100.00',
            allowances_total: '0.00',
            overtime_pay: '0.00',
            bonus_pay: '0.00',
            unpaid_leave_deduction: '0.00',
            edu_deduction: '5.00',
            fixed_deduction: '5.00',
            deductions_total: '10.00',
            gross_pay: '100.00',
            net_pay: '90.00',
            overtime_minutes: 0,
            unpaid_leave_days: '0.00',
            currency: 'INR',
            line_items: [],
          },
        ],
      })
    ).not.toThrow();

    expect(() =>
      validatePayrollResultIntegrity({
        organization_id: 'org-1',
        period_year: 2026,
        period_month: 12,
        calendar_days: 31,
        currency: 'INR',
        rule_version_code: 'EDU-RULE-2026-V1',
        input_snapshot_hash: 'abc',
        employee_count: 1,
        total_gross: '100.00',
        total_deductions: '10.00',
        total_net: '95.00', // mismatched!
        disclaimer: 'edu',
        entries: [
          {
            employee_id: 'e1',
            employee_code: 'PC-1',
            basic_salary: '100.00',
            allowances_total: '0.00',
            overtime_pay: '0.00',
            bonus_pay: '0.00',
            unpaid_leave_deduction: '0.00',
            edu_deduction: '5.00',
            fixed_deduction: '5.00',
            deductions_total: '10.00',
            gross_pay: '100.00',
            net_pay: '90.00',
            overtime_minutes: 0,
            unpaid_leave_days: '0.00',
            currency: 'INR',
            line_items: [],
          },
        ],
      })
    ).toThrow(/Batch totals do not reconcile/);
  });
});
