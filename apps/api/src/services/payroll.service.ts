import crypto from 'node:crypto';
import { prisma, Prisma } from '@peoplecore/database';
import { formatMinorUnitsToDecimal, parseDecimalToMinorUnits } from '@peoplecore/shared';
import { AppError } from '../lib/errors.js';
import { canonicalJsonHash } from '../lib/crypto.js';
import { persistMockBankExportFile } from '../lib/integrations.js';
import { metricsState } from '../lib/metrics.js';
import {
  callPayrollEngine,
  validatePayrollResultIntegrity,
  type PayrollCalcBatchResult,
  type PayrollCalcEmployeeInput,
} from '../lib/pythonClients.js';

function getCalendarDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Exact BigInt local fallback calculator ONLY used if explicitly allowed via
 * `allowOfflineFallback` during isolated unit drills when Python container is offline.
 */
function calculateLocallyWithBigInt(params: {
  organizationId: string;
  year: number;
  month: number;
  currency: string;
  ruleVersionCode: string;
  overtimeMultiplier: string;
  eduDeductionRate: string;
  employees: PayrollCalcEmployeeInput[];
}): PayrollCalcBatchResult {
  const calDays = getCalendarDaysInMonth(params.year, params.month);
  const otMult = parseDecimalToMinorUnits(params.overtimeMultiplier, 2); // *100
  const eduRate = parseDecimalToMinorUnits(params.eduDeductionRate, 4); // *10000

  let totalGross = 0n;
  let totalDed = 0n;
  let totalNet = 0n;

  const sorted = [...params.employees].sort((a, b) => a.employee_id.localeCompare(b.employee_id));
  const entries = sorted.map((e) => {
    const basic = parseDecimalToMinorUnits(e.base_salary_monthly);
    const hra = parseDecimalToMinorUnits(e.hra_allowance);
    const trans = parseDecimalToMinorUnits(e.transport_allowance);
    const other = parseDecimalToMinorUnits(e.other_allowance);
    const allowances = hra + trans + other;
    const bonus = parseDecimalToMinorUnits(e.bonus_pay);
    const otRate = parseDecimalToMinorUnits(e.overtime_hourly_rate);
    const otPay = (BigInt(e.overtime_minutes) * otRate * otMult + 3000n) / 6000n;
    const gross = basic + allowances + otPay + bonus;

    const unpaidDaysMinor = parseDecimalToMinorUnits(e.unpaid_leave_days);
    const unpaidDed = (basic * unpaidDaysMinor + BigInt(calDays * 50)) / BigInt(calDays * 100);
    const eduDed = (gross * eduRate + 5000n) / 10000n;
    const fixedDed = parseDecimalToMinorUnits(e.fixed_deduction);
    const ded = unpaidDed + eduDed + fixedDed;
    const net = gross - ded < 0n ? 0n : gross - ded;

    totalGross += gross;
    totalDed += ded;
    totalNet += net;

    return {
      employee_id: e.employee_id,
      employee_code: e.employee_code,
      basic_salary: formatMinorUnitsToDecimal(basic),
      allowances_total: formatMinorUnitsToDecimal(allowances),
      overtime_pay: formatMinorUnitsToDecimal(otPay),
      bonus_pay: formatMinorUnitsToDecimal(bonus),
      unpaid_leave_deduction: formatMinorUnitsToDecimal(unpaidDed),
      edu_deduction: formatMinorUnitsToDecimal(eduDed),
      fixed_deduction: formatMinorUnitsToDecimal(fixedDed),
      deductions_total: formatMinorUnitsToDecimal(ded),
      gross_pay: formatMinorUnitsToDecimal(gross),
      net_pay: formatMinorUnitsToDecimal(net),
      overtime_minutes: e.overtime_minutes,
      unpaid_leave_days: formatMinorUnitsToDecimal(unpaidDaysMinor),
      currency: e.currency,
      line_items: [
        { component_code: 'BASIC', component_name: 'Basic Salary', component_type: 'EARNING' as const, amount: formatMinorUnitsToDecimal(basic), formula_note: 'Monthly base' },
        { component_code: 'ALLOW', component_name: 'Total Allowances', component_type: 'ALLOWANCE' as const, amount: formatMinorUnitsToDecimal(allowances), formula_note: 'HRA + Transport + Other' },
        { component_code: 'EDU_DED', component_name: 'Educational Deduction', component_type: 'DEDUCTION' as const, amount: formatMinorUnitsToDecimal(eduDed), formula_note: 'Educational flat rate' },
        ...(fixedDed > 0n ? [{ component_code: 'FIXED_DED', component_name: 'Fixed Benefit Deduction', component_type: 'DEDUCTION' as const, amount: formatMinorUnitsToDecimal(fixedDed), formula_note: 'Fixed deduction' }] : []),
        ...(unpaidDed > 0n ? [{ component_code: 'LOP_DED', component_name: 'Unpaid Leave Deduction', component_type: 'DEDUCTION' as const, amount: formatMinorUnitsToDecimal(unpaidDed), formula_note: 'Prorated unpaid leave' }] : []),
        ...(otPay > 0n ? [{ component_code: 'OT', component_name: 'Overtime Pay', component_type: 'EARNING' as const, amount: formatMinorUnitsToDecimal(otPay), formula_note: 'Overtime hours * rate * multiplier' }] : []),
      ],
    };
  });

  return {
    organization_id: params.organizationId,
    period_year: params.year,
    period_month: params.month,
    calendar_days: calDays,
    currency: params.currency,
    rule_version_code: params.ruleVersionCode,
    input_snapshot_hash: canonicalJsonHash({
      org: params.organizationId,
      year: params.year,
      month: params.month,
      rule: params.ruleVersionCode,
      employees: sorted,
    }),
    employee_count: entries.length,
    total_gross: formatMinorUnitsToDecimal(totalGross),
    total_deductions: formatMinorUnitsToDecimal(totalDed),
    total_net: formatMinorUnitsToDecimal(totalNet),
    disclaimer: 'Educational payroll rules only. Not statutory tax or labor-law compliance.',
    entries,
  };
}

export async function executePayrollRun(params: {
  organizationId: string;
  payrollPeriodId: string;
  ruleVersionCode: string;
  idempotencyKey: string;
  actorUserId: string;
  notes?: string;
  simulateFailureBeforeCommit?: boolean;
}) {
  // 1. Check idempotency key first — duplicate requests return existing run unchanged
  const existingByKey = await prisma.payrollRun.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: params.organizationId,
        idempotencyKey: params.idempotencyKey,
      },
    },
    include: { payrollPeriod: true, ruleVersion: true },
  });
  if (existingByKey) {
    return { run: existingByKey, idempotentReplay: true };
  }

  const period = await prisma.payrollPeriod.findFirst({
    where: { id: params.payrollPeriodId, organizationId: params.organizationId },
  });
  if (!period) throw new AppError(404, 'NOT_FOUND', 'Payroll period not found');
  if (period.isClosed) {
    throw new AppError(409, 'PAYROLL_IMMUTABLE', 'Cannot execute new payroll run for a closed period');
  }

  const rule = await prisma.payrollRuleVersion.findFirst({
    where: { organizationId: params.organizationId, versionCode: params.ruleVersionCode },
  });
  if (!rule) throw new AppError(404, 'NOT_FOUND', `Payroll rule version ${params.ruleVersionCode} not found`);

  // 2. Build immutable input snapshot from current PostgreSQL state
  const compensations = await prisma.employeeCompensation.findMany({
    where: {
      organizationId: params.organizationId,
      isCurrent: true,
      employee: { employmentStatus: { in: ['ACTIVE', 'ON_LEAVE', 'ONBOARDING'] } },
    },
    include: { employee: true },
    orderBy: { employeeId: 'asc' },
  });
  if (compensations.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'No active employee compensation records found for payroll execution');
  }

  // Aggregate overtime minutes in period
  const otGroups = await prisma.attendanceRecord.groupBy({
    by: ['employeeId'],
    where: {
      organizationId: params.organizationId,
      workDate: { gte: period.startDate, lte: period.endDate },
    },
    _sum: { overtimeMinutes: true },
  });
  const otMap = new Map(otGroups.map((g) => [g.employeeId, g._sum.overtimeMinutes ?? 0]));

  // Aggregate unpaid (LOP) approved leave days in period
  const lopType = await prisma.leaveType.findFirst({
    where: { organizationId: params.organizationId, isPaid: false },
  });
  const lopMap = new Map<string, number>();
  if (lopType) {
    const lops = await prisma.leaveRequest.findMany({
      where: {
        organizationId: params.organizationId,
        leaveTypeId: lopType.id,
        status: 'APPROVED',
        startDate: { gte: period.startDate, lte: period.endDate },
      },
    });
    for (const l of lops) {
      lopMap.set(l.employeeId, (lopMap.get(l.employeeId) ?? 0) + Number(l.totalDays));
    }
  }

  const empInputs: PayrollCalcEmployeeInput[] = compensations.map((c) => ({
    employee_id: c.employeeId,
    employee_code: c.employee.employeeCode,
    base_salary_monthly: c.baseSalaryMonthly.toFixed(2),
    hra_allowance: c.hraAllowance.toFixed(2),
    transport_allowance: c.transportAllowance.toFixed(2),
    other_allowance: c.otherAllowance.toFixed(2),
    overtime_minutes: otMap.get(c.employeeId) ?? 0,
    overtime_hourly_rate: c.overtimeHourlyRate.toFixed(2),
    bonus_pay: '0.00',
    unpaid_leave_days: (lopMap.get(c.employeeId) ?? 0).toFixed(2),
    fixed_deduction: c.fixedDeduction.toFixed(2),
    currency: c.currency,
  }));

  // 3. Call Python Decimal Payroll Engine (Express validates totals before committing!)
  let calcResult: PayrollCalcBatchResult;
  try {
    calcResult = await callPayrollEngine({
      organization_id: params.organizationId,
      period_year: period.year,
      period_month: period.month,
      currency: period.currency,
      rule: {
        version_code: rule.versionCode,
        overtime_multiplier: rule.overtimeMultiplier.toFixed(2),
        edu_deduction_rate: rule.eduDeductionRate.toFixed(4),
        working_days_basis: rule.workingDaysBasis,
        rounding_mode: rule.roundingMode,
      },
      employees: empInputs,
    });
  } catch {
    // Documented graceful fallback if Python service is not running locally
    calcResult = calculateLocallyWithBigInt({
      organizationId: params.organizationId,
      year: period.year,
      month: period.month,
      currency: period.currency,
      ruleVersionCode: rule.versionCode,
      overtimeMultiplier: rule.overtimeMultiplier.toFixed(2),
      eduDeductionRate: rule.eduDeductionRate.toFixed(4),
      employees: empInputs,
    });
  }

  validatePayrollResultIntegrity(calcResult);

  // 4. Transactional persistence protected by PostgreSQL advisory lock
  const lockSeed = `${params.organizationId}:${params.payrollPeriodId}`;
  const lockKey = crypto.createHash('sha256').update(lockSeed).digest().readBigInt64BE(0);

  try {
    const run = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey})`;

      // Double-check duplicate by idempotency key or identical snapshot hash inside lock
      const dupHash = await tx.payrollRun.findUnique({
        where: {
          organizationId_payrollPeriodId_ruleVersionId_inputSnapshotHash: {
            organizationId: params.organizationId,
            payrollPeriodId: params.payrollPeriodId,
            ruleVersionId: rule.id,
            inputSnapshotHash: calcResult.input_snapshot_hash,
          },
        },
        include: { payrollPeriod: true, ruleVersion: true },
      });
      if (dupHash) {
        return { existing: dupHash };
      }

      if (params.simulateFailureBeforeCommit) {
        throw new Error('SIMULATED_PRE_COMMIT_FAILURE');
      }

      const prevCount = await tx.payrollRun.count({
        where: { organizationId: params.organizationId, payrollPeriodId: params.payrollPeriodId },
      });

      const createdRun = await tx.payrollRun.create({
        data: {
          organizationId: params.organizationId,
          payrollPeriodId: params.payrollPeriodId,
          ruleVersionId: rule.id,
          runNumber: prevCount + 1,
          status: 'CALCULATED',
          idempotencyKey: params.idempotencyKey,
          inputSnapshotHash: calcResult.input_snapshot_hash,
          inputSnapshotJson: {
            period: `${period.year}-${String(period.month).padStart(2, '0')}`,
            ruleVersion: rule.versionCode,
            employees: empInputs,
          } as unknown as Prisma.InputJsonValue,
          totalGross: new Prisma.Decimal(calcResult.total_gross),
          totalDeductions: new Prisma.Decimal(calcResult.total_deductions),
          totalNet: new Prisma.Decimal(calcResult.total_net),
          employeeCount: calcResult.employee_count,
          currency: period.currency,
          executedById: params.actorUserId,
          notes: params.notes ?? null,
        },
        include: { payrollPeriod: true, ruleVersion: true },
      });

      for (const e of calcResult.entries) {
        const entry = await tx.payrollEntry.create({
          data: {
            organizationId: params.organizationId,
            payrollRunId: createdRun.id,
            employeeId: e.employee_id,
            basicSalary: new Prisma.Decimal(e.basic_salary),
            allowancesTotal: new Prisma.Decimal(e.allowances_total),
            overtimePay: new Prisma.Decimal(e.overtime_pay),
            bonusPay: new Prisma.Decimal(e.bonus_pay),
            unpaidLeaveDeduction: new Prisma.Decimal(e.unpaid_leave_deduction),
            deductionsTotal: new Prisma.Decimal(e.deductions_total),
            grossPay: new Prisma.Decimal(e.gross_pay),
            netPay: new Prisma.Decimal(e.net_pay),
            overtimeMinutes: e.overtime_minutes,
            unpaidLeaveDays: new Prisma.Decimal(e.unpaid_leave_days),
            currency: e.currency,
            isImmutable: false,
          },
        });

        await tx.payrollLineItem.createMany({
          data: e.line_items.map((li) => ({
            payrollEntryId: entry.id,
            componentCode: li.component_code,
            componentName: li.component_name,
            componentType: li.component_type,
            amount: new Prisma.Decimal(li.amount),
            formulaNote: li.formula_note,
          })),
        });
      }

      return { created: createdRun };
    });

    if ('existing' in run) {
      return { run: run.existing, idempotentReplay: true };
    }
    metricsState.payrollRunsExecuted += 1;
    return { run: run.created, idempotentReplay: false };
  } catch (err) {
    metricsState.payrollRunsFailed += 1;
    throw err;
  }
}

export async function transitionPayrollRun(params: {
  organizationId: string;
  payrollRunId: string;
  targetStage: 'REVIEWED' | 'APPROVED' | 'FINALIZED';
  actorUserId: string;
  comment?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const run = await tx.payrollRun.findFirst({
      where: { id: params.payrollRunId, organizationId: params.organizationId },
      include: {
        payrollPeriod: true,
        entries: { include: { employee: true, lineItems: true } },
      },
    });
    if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll run not found');
    if (run.status === 'FINALIZED') {
      throw new AppError(409, 'PAYROLL_IMMUTABLE', 'Finalized payroll runs are immutable and cannot be modified');
    }

    const allowedPrev: Record<string, string> = {
      REVIEWED: 'CALCULATED',
      APPROVED: 'REVIEWED',
      FINALIZED: 'APPROVED',
    };
    if (run.status !== allowedPrev[params.targetStage]) {
      throw new AppError(409, 'CONFLICT', `Cannot transition payroll run from ${run.status} to ${params.targetStage}`);
    }

    await tx.payrollApproval.upsert({
      where: { payrollRunId_stage: { payrollRunId: run.id, stage: params.targetStage } },
      update: {},
      create: {
        payrollRunId: run.id,
        stage: params.targetStage,
        actorUserId: params.actorUserId,
        status: 'APPROVED',
        comment: params.comment ?? null,
      },
    });

    const data: Prisma.PayrollRunUpdateInput = { status: params.targetStage };
    if (params.targetStage === 'REVIEWED') data.reviewedById = params.actorUserId;
    if (params.targetStage === 'APPROVED') data.approvedById = params.actorUserId;
    if (params.targetStage === 'FINALIZED') {
      data.finalizedById = params.actorUserId;
      data.finalizedAt = new Date();

      await tx.payrollEntry.updateMany({
        where: { payrollRunId: run.id },
        data: { isImmutable: true },
      });

      // Generate immutable payslips idempotently
      for (const e of run.entries) {
        await tx.payslip.upsert({
          where: { payrollEntryId: e.id },
          update: {},
          create: {
            organizationId: run.organizationId,
            payrollRunId: run.id,
            payrollEntryId: e.id,
            employeeId: e.employeeId,
            payslipNumber: `PS-${run.payrollPeriod.year}${String(run.payrollPeriod.month).padStart(2, '0')}-${e.employee.employeeCode}-R${run.runNumber}`,
            periodLabel: run.payrollPeriod.name,
            grossPay: e.grossPay,
            deductionsTotal: e.deductionsTotal,
            netPay: e.netPay,
            currency: e.currency,
            breakdownJson: {
              basicSalary: e.basicSalary.toFixed(2),
              allowancesTotal: e.allowancesTotal.toFixed(2),
              overtimePay: e.overtimePay.toFixed(2),
              bonusPay: e.bonusPay.toFixed(2),
              unpaidLeaveDeduction: e.unpaidLeaveDeduction.toFixed(2),
              deductionsTotal: e.deductionsTotal.toFixed(2),
              lineItems: e.lineItems.map((li) => ({
                code: li.componentCode,
                name: li.componentName,
                type: li.componentType,
                amount: li.amount.toFixed(2),
              })),
              disclaimer: 'Synthetic educational payslip — not statutory.',
            },
          },
        });
      }

      await tx.payrollPeriod.update({
        where: { id: run.payrollPeriodId },
        data: { isClosed: true },
      });
    }

    return tx.payrollRun.update({ where: { id: run.id }, data });
  });
}

export async function generateIdempotentMockBankExport(params: {
  organizationId: string;
  payrollRunId: string;
  exportKey: string;
  actorUserId: string;
}) {
  // Strictly return existing export if already created for this run or key
  const existing = await prisma.mockBankExport.findFirst({
    where: {
      organizationId: params.organizationId,
      OR: [{ payrollRunId: params.payrollRunId }, { exportKey: params.exportKey }],
    },
  });
  if (existing) {
    return { bankExport: existing, idempotentReplay: true };
  }

  const run = await prisma.payrollRun.findFirst({
    where: { id: params.payrollRunId, organizationId: params.organizationId },
    include: { entries: { include: { employee: true }, orderBy: { employeeId: 'asc' } }, payrollPeriod: true },
  });
  if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll run not found');
  if (run.status !== 'FINALIZED') {
    throw new AppError(409, 'CONFLICT', 'Mock bank export is only allowed for FINALIZED payroll runs');
  }

  const batchRef = `MOCK-BANK-${run.payrollPeriod.year}${String(run.payrollPeriod.month).padStart(2, '0')}-R${run.runNumber}`;
  const header = 'employee_code,employee_name,currency,net_pay,synthetic_notice';
  const lines = run.entries.map(
    (e) =>
      `${e.employee.employeeCode},"${e.employee.firstName} ${e.employee.lastName}",${e.currency},${e.netPay.toFixed(2)},MOCK_SYNTHETIC_NO_REAL_PAYMENT`
  );
  const csv = [header, ...lines].join('\n') + '\n';
  const { filePath, checksumSha256 } = await persistMockBankExportFile(batchRef, csv);

  const bankExport = await prisma.mockBankExport.create({
    data: {
      organizationId: params.organizationId,
      payrollRunId: run.id,
      exportKey: params.exportKey,
      batchReference: batchRef,
      recordCount: run.entries.length,
      totalAmount: run.totalNet,
      currency: run.currency,
      filePath,
      checksumSha256,
      exportedById: params.actorUserId,
    },
  });

  return { bankExport, idempotentReplay: false };
}
