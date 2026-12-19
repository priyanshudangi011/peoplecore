import { env } from '../config/env.js';
import { logger } from './logger.js';
import { formatMinorUnitsToDecimal, parseDecimalToMinorUnits } from '@peoplecore/shared';

export interface PayrollCalcEmployeeInput {
  employee_id: string;
  employee_code: string;
  base_salary_monthly: string;
  hra_allowance: string;
  transport_allowance: string;
  other_allowance: string;
  overtime_minutes: number;
  overtime_hourly_rate: string;
  bonus_pay: string;
  unpaid_leave_days: string;
  fixed_deduction: string;
  currency: string;
}

export interface PayrollCalcBatchRequest {
  organization_id: string;
  period_year: number;
  period_month: number;
  currency: string;
  rule: {
    version_code: string;
    overtime_multiplier: string;
    edu_deduction_rate: string;
    working_days_basis: string;
    rounding_mode: string;
  };
  employees: PayrollCalcEmployeeInput[];
}

export interface PayrollCalcBatchResult {
  organization_id: string;
  period_year: number;
  period_month: number;
  calendar_days: number;
  currency: string;
  rule_version_code: string;
  input_snapshot_hash: string;
  employee_count: number;
  total_gross: string;
  total_deductions: string;
  total_net: string;
  disclaimer: string;
  entries: Array<{
    employee_id: string;
    employee_code: string;
    basic_salary: string;
    allowances_total: string;
    overtime_pay: string;
    bonus_pay: string;
    unpaid_leave_deduction: string;
    edu_deduction: string;
    fixed_deduction: string;
    deductions_total: string;
    gross_pay: string;
    net_pay: string;
    overtime_minutes: number;
    unpaid_leave_days: string;
    currency: string;
    line_items: Array<{
      component_code: string;
      component_name: string;
      component_type: 'EARNING' | 'ALLOWANCE' | 'DEDUCTION' | 'BONUS';
      amount: string;
      formula_note: string;
    }>;
  }>;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Service-Token': env.internalServiceToken,
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function callPayrollEngine(req: PayrollCalcBatchRequest): Promise<PayrollCalcBatchResult> {
  const resp = await fetchWithTimeout(`${env.payrollServiceUrl}/api/v1/calculate`, {
    method: 'POST',
    body: JSON.stringify(req),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    logger.error('Payroll engine returned error', { status: resp.status, errText });
    throw new Error(`Payroll engine failed (${resp.status}): ${errText}`);
  }
  return (await resp.json()) as PayrollCalcBatchResult;
}

export async function callAnalyticsSummary(payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  try {
    const resp = await fetchWithTimeout(`${env.analyticsServiceUrl}/api/v1/analytics/summary`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 5000);
    if (!resp.ok) return null;
    return (await resp.json()) as Record<string, unknown>;
  } catch (err) {
    logger.warn('Analytics service unreachable, using graceful fallback', { err: String(err) });
    return null;
  }
}

export async function callAiChat(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  try {
    const resp = await fetchWithTimeout(`${env.analyticsServiceUrl}/api/v1/ai/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, 15000);
    if (!resp.ok) {
      throw new Error(`AI service status ${resp.status}`);
    }
    return (await resp.json()) as Record<string, unknown>;
  } catch (err) {
    logger.warn('AI service degraded, returning safe fallback response', { err: String(err) });
    return {
      reply:
        'The AI HR Assistant is temporarily unavailable, but all core HRMS, attendance, leave, and payroll features remain fully operational. Please retry shortly.',
      citations: [],
      provider: 'fallback',
      model: 'degraded-local',
      prompt_key: 'hr_assistant_system',
      prompt_version: 'fallback',
      refused: false,
      fallback_used: true,
      prompt_tokens: 0,
      completion_tokens: 24,
      latency_ms: 0,
    };
  }
}

export async function callAgentLeavePlanner(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  const resp = await fetchWithTimeout(`${env.analyticsServiceUrl}/api/v1/agent/leave/plan`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }, 8000);
  if (!resp.ok) {
    throw new Error(`Agent planner status ${resp.status}`);
  }
  return (await resp.json()) as Record<string, unknown>;
}

/**
 * Exact BigInt validation helper ensuring Python payroll engine output reconciles
 * exactly with gross - deductions = net before Express commits to PostgreSQL.
 */
export function validatePayrollResultIntegrity(result: PayrollCalcBatchResult): void {
  let sumGross = 0n;
  let sumDed = 0n;
  let sumNet = 0n;
  for (const e of result.entries) {
    const g = parseDecimalToMinorUnits(e.gross_pay);
    const d = parseDecimalToMinorUnits(e.deductions_total);
    const n = parseDecimalToMinorUnits(e.net_pay);
    if (g < 0n || d < 0n || n < 0n) {
      throw new Error(`Negative monetary amount detected for ${e.employee_code}`);
    }
    const expectedNet = g - d < 0n ? 0n : g - d;
    if (expectedNet !== n) {
      throw new Error(
        `Reconciliation mismatch for ${e.employee_code}: expected net ${formatMinorUnitsToDecimal(expectedNet)}, got ${e.net_pay}`
      );
    }
    sumGross += g;
    sumDed += d;
    sumNet += n;
  }
  if (
    sumGross !== parseDecimalToMinorUnits(result.total_gross) ||
    sumDed !== parseDecimalToMinorUnits(result.total_deductions) ||
    sumNet !== parseDecimalToMinorUnits(result.total_net)
  ) {
    throw new Error('Batch totals do not reconcile with sum of employee payroll entries');
  }
}
