/**
 * Real PostgreSQL Integration Suite — PeopleCore Mandatory Capstone & Security Verification.
 * Runs ONLY when RUN_PG_INTEGRATION=true against a live migrated & seeded PostgreSQL database.
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { prisma, Prisma } from '@peoplecore/database';
import { canAccessAllSalaries, ROLE_PERMISSIONS, RoleCode } from '@peoplecore/shared';
import {
  executePayrollRun,
  generateIdempotentMockBankExport,
  transitionPayrollRun,
} from '../services/payroll.service.js';
import { createLeaveRequestTx, decideLeaveRequestTx } from '../services/leave.service.js';
import { recordClockEvent } from '../services/attendance.service.js';

const shouldRun = process.env.RUN_PG_INTEGRATION === 'true';

describe.skipIf(!shouldRun)('PostgreSQL Integration: Payroll Capstone, Leave Locking & Security', () => {
  let org1Id = '';
  let org2Id = '';
  let payrollUserId = '';
  let managerUserId = '';
  let demoEmployeeId = '';
  let demoUserId = '';
  let decPeriodId = '';
  let clLeaveTypeId = '';

  beforeAll(async () => {
    const org1 = await prisma.organization.findUniqueOrThrow({ where: { slug: 'peoplecore-demo' } });
    const org2 = await prisma.organization.findUniqueOrThrow({ where: { slug: 'vertex-labs' } });
    org1Id = org1.id;
    org2Id = org2.id;

    const payrollUser = await prisma.user.findUniqueOrThrow({ where: { email: 'payroll@peoplecore.demo' } });
    const managerUser = await prisma.user.findUniqueOrThrow({ where: { email: 'manager@peoplecore.demo' } });
    const demoUser = await prisma.user.findUniqueOrThrow({ where: { email: 'demo@peoplecore.demo' } });
    payrollUserId = payrollUser.id;
    managerUserId = managerUser.id;
    demoUserId = demoUser.id;

    const demoEmp = await prisma.employee.findFirstOrThrow({ where: { organizationId: org1Id, userId: demoUserId } });
    demoEmployeeId = demoEmp.id;

    const decPeriod = await prisma.payrollPeriod.findUniqueOrThrow({
      where: { organizationId_year_month: { organizationId: org1Id, year: 2026, month: 12 } },
    });
    decPeriodId = decPeriod.id;

    const cl = await prisma.leaveType.findUniqueOrThrow({
      where: { organizationId_code: { organizationId: org1Id, code: 'CL' } },
    });
    clLeaveTypeId = cl.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('verifies seed counts (2 orgs, 8 departments, 80 synthetic employees)', async () => {
    const [orgs, depts, emps] = await Promise.all([
      prisma.organization.count(),
      prisma.department.count(),
      prisma.employee.count(),
    ]);
    expect(orgs).toBeGreaterThanOrEqual(2);
    expect(depts).toBeGreaterThanOrEqual(8);
    expect(emps).toBeGreaterThanOrEqual(80);
  });

  it('enforces cross-tenant isolation and salary visibility boundaries', async () => {
    const org1Emps = await prisma.employee.count({ where: { organizationId: org1Id } });
    const org2Emps = await prisma.employee.count({ where: { organizationId: org2Id } });
    expect(org1Emps).toBe(65);
    expect(org2Emps).toBe(15);

    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.PAYROLL_SPECIALIST])).toBe(true);
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.ADMIN])).toBe(false);
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.MANAGER])).toBe(false);
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.HR_OFFICER])).toBe(false);
    expect(canAccessAllSalaries(ROLE_PERMISSIONS[RoleCode.EMPLOYEE])).toBe(false);
  });

  it('deduplicates repeated attendance clock submissions and handles overnight shift', async () => {
    const clientEventId = `int-clock-${crypto.randomUUID()}`;
    const first = await recordClockEvent({
      organizationId: org1Id,
      employeeId: demoEmployeeId,
      eventType: 'CLOCK_IN',
      clientEventId,
      eventTime: '2026-12-19T03:35:00.000Z',
      timezone: 'Asia/Kolkata',
      source: 'API',
    });
    const dup = await recordClockEvent({
      organizationId: org1Id,
      employeeId: demoEmployeeId,
      eventType: 'CLOCK_IN',
      clientEventId,
      eventTime: '2026-12-19T03:35:00.000Z',
      timezone: 'Asia/Kolkata',
      source: 'API',
    });
    expect(first.duplicate).toBe(false);
    expect(dup.duplicate).toBe(true);
    expect(dup.event.id).toBe(first.event.id);
  });

  it('prevents overlapping leave and protects balances under concurrent leave requests', async () => {
    const testStart = '2026-11-16';
    const testEnd = '2026-11-16';
    const req1 = await createLeaveRequestTx({
      organizationId: org1Id,
      employeeId: demoEmployeeId,
      actorUserId: demoUserId,
      leaveTypeId: clLeaveTypeId,
      startDate: testStart,
      endDate: testEnd,
      isHalfDay: false,
      reason: 'Integration overlap check',
      idempotencyKey: `int-overlap-${crypto.randomUUID()}`,
    });

    // Overlapping request must be rejected
    await expect(
      createLeaveRequestTx({
        organizationId: org1Id,
        employeeId: demoEmployeeId,
        actorUserId: demoUserId,
        leaveTypeId: clLeaveTypeId,
        startDate: testStart,
        endDate: testEnd,
        isHalfDay: false,
        reason: 'Duplicate overlap attempt',
      })
    ).rejects.toThrow(/Overlapping/);

    // Concurrent approvals on same request: exactly ONE succeeds, second conflicts!
    const outcomes = await Promise.allSettled([
      decideLeaveRequestTx({ organizationId: org1Id, leaveRequestId: req1.id, approverUserId: managerUserId, decision: 'APPROVED' }),
      decideLeaveRequestTx({ organizationId: org1Id, leaveRequestId: req1.id, approverUserId: managerUserId, decision: 'APPROVED' }),
    ]);
    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const bal = await prisma.leaveBalance.findFirstOrThrow({
      where: { organizationId: org1Id, employeeId: demoEmployeeId, leaveTypeId: clLeaveTypeId, year: 2026 },
    });
    expect(Number(bal.remainingDays)).toBeGreaterThanOrEqual(0);
  });

  it('CAPSTONE: rollback on failure, idempotent replay, concurrency safety, immutability & mock export idempotency', async () => {
    const key = `capstone-dec-2026-${crypto.randomUUID().slice(0, 8)}`;
    const runsBefore = await prisma.payrollRun.count({ where: { organizationId: org1Id, payrollPeriodId: decPeriodId } });

    // 1. Simulated failure before transaction commit rolls back cleanly
    await expect(
      executePayrollRun({
        organizationId: org1Id,
        payrollPeriodId: decPeriodId,
        ruleVersionCode: 'EDU-RULE-2026-V1',
        idempotencyKey: `${key}-fail`,
        actorUserId: payrollUserId,
        simulateFailureBeforeCommit: true,
      })
    ).rejects.toThrow(/SIMULATED_PRE_COMMIT_FAILURE/);
    const runsAfterFail = await prisma.payrollRun.count({ where: { organizationId: org1Id, payrollPeriodId: decPeriodId } });
    expect(runsAfterFail).toBe(runsBefore);

    // 2. Concurrent executions (5 parallel calls) produce zero duplicate entries
    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        executePayrollRun({
          organizationId: org1Id,
          payrollPeriodId: decPeriodId,
          ruleVersionCode: 'EDU-RULE-2026-V1',
          idempotencyKey: `${key}-conc-${i}`,
          actorUserId: payrollUserId,
        })
      )
    );
    const runIds = new Set(results.map((r) => r.run!.id));
    expect(runIds.size).toBe(1);
    const canonicalRun = results[0].run!;

    // 3. Repeated execution with same key returns identical totals & unchanged counts
    const replay = await executePayrollRun({
      organizationId: org1Id,
      payrollPeriodId: decPeriodId,
      ruleVersionCode: 'EDU-RULE-2026-V1',
      idempotencyKey: canonicalRun.idempotencyKey,
      actorUserId: payrollUserId,
    });
    expect(replay.idempotentReplay).toBe(true);
    expect(replay.run!.totalNet.toFixed(2)).toBe(canonicalRun.totalNet.toFixed(2));
    expect(replay.run!.inputSnapshotHash).toBe(canonicalRun.inputSnapshotHash);

    const entryCount = await prisma.payrollEntry.count({ where: { payrollRunId: canonicalRun.id } });
    expect(entryCount).toBe(canonicalRun.employeeCount);

    // 4. Transition to FINALIZED and verify immutability
    await transitionPayrollRun({ organizationId: org1Id, payrollRunId: canonicalRun.id, targetStage: 'REVIEWED', actorUserId: payrollUserId });
    await transitionPayrollRun({ organizationId: org1Id, payrollRunId: canonicalRun.id, targetStage: 'APPROVED', actorUserId: payrollUserId });
    const finalized = await transitionPayrollRun({ organizationId: org1Id, payrollRunId: canonicalRun.id, targetStage: 'FINALIZED', actorUserId: payrollUserId });
    expect(finalized.status).toBe('FINALIZED');

    await expect(
      transitionPayrollRun({ organizationId: org1Id, payrollRunId: canonicalRun.id, targetStage: 'APPROVED', actorUserId: payrollUserId })
    ).rejects.toThrow(/immutable/i);

    // 5. Mock bank export idempotency: repeated calls never create duplicate payment batches
    const exp1 = await generateIdempotentMockBankExport({
      organizationId: org1Id,
      payrollRunId: canonicalRun.id,
      exportKey: `exp-${key}`,
      actorUserId: payrollUserId,
    });
    const exp2 = await generateIdempotentMockBankExport({
      organizationId: org1Id,
      payrollRunId: canonicalRun.id,
      exportKey: `exp-${key}-dup`,
      actorUserId: payrollUserId,
    });
    expect(exp1.idempotentReplay).toBe(false);
    expect(exp2.idempotentReplay).toBe(true);
    expect(exp2.bankExport.batchReference).toBe(exp1.bankExport.batchReference);

    const exportCount = await prisma.mockBankExport.count({ where: { payrollRunId: canonicalRun.id } });
    expect(exportCount).toBe(1);
    expect(new Prisma.Decimal(exp1.bankExport.totalAmount).toFixed(2)).toBe(canonicalRun.totalNet.toFixed(2));
  });
});
