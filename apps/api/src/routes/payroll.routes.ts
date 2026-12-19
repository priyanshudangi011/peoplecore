import { Router } from 'express';
import { prisma, Prisma } from '@peoplecore/database';
import {
  PermissionCode,
  createPayrollAdjustmentSchema,
  createPayrollPeriodSchema,
  executePayrollRunSchema,
  updateCompensationSchema,
} from '@peoplecore/shared';
import { AppError } from '../lib/errors.js';
import { requireAuth, requirePermission, sendSuccess, writeAuditLog } from '../middleware/auth.js';
import {
  executePayrollRun,
  generateIdempotentMockBankExport,
  transitionPayrollRun,
} from '../services/payroll.service.js';

export const payrollRouter = Router();
payrollRouter.use(requireAuth);

// --- Personal Payslips (Self-service ONLY for employees/managers/admin; all for payroll specialist) ---
payrollRouter.get('/payslips/me', async (req, res, next) => {
  try {
    if (!req.user!.employeeId) return sendSuccess(res, []);
    const slips = await prisma.payslip.findMany({
      where: { organizationId: req.user!.orgId, employeeId: req.user!.employeeId },
      orderBy: { issuedAt: 'desc' },
    });
    return sendSuccess(res, slips);
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/payslips/:id', async (req, res, next) => {
  try {
    const slip = await prisma.payslip.findFirst({
      where: { id: req.params.id, organizationId: req.user!.orgId },
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true, jobTitle: true } } },
    });
    if (!slip) throw new AppError(404, 'NOT_FOUND', 'Payslip not found');

    const isOwner = req.user!.employeeId && slip.employeeId === req.user!.employeeId;
    const isPayroll = req.user!.permissions.includes(PermissionCode.PAYROLL_PAYSLIP_READ_ALL);
    if (!isOwner && !isPayroll) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to view this payslip');
    }
    return sendSuccess(res, slip);
  } catch (err) {
    next(err);
  }
});

// --- Strictly Payroll Specialist Only Routes (Admin & Manager blocked by default!) ---
payrollRouter.get('/compensation', requirePermission(PermissionCode.PAYROLL_COMPENSATION_READ), async (req, res, next) => {
  try {
    const rows = await prisma.employeeCompensation.findMany({
      where: { organizationId: req.user!.orgId, isCurrent: true },
      include: {
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true, jobTitle: true, department: { select: { name: true } } },
        },
        salaryStructure: { select: { code: true, name: true } },
      },
      orderBy: { employee: { employeeCode: 'asc' } },
    });
    return sendSuccess(res, rows);
  } catch (err) {
    next(err);
  }
});

payrollRouter.put('/compensation/:employeeId', requirePermission(PermissionCode.PAYROLL_COMPENSATION_WRITE), async (req, res, next) => {
  try {
    const body = updateCompensationSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const emp = await prisma.employee.findFirst({ where: { id: String(req.params.employeeId), organizationId: orgId } });
    if (!emp) throw new AppError(404, 'NOT_FOUND', 'Employee not found');

    const updated = await prisma.$transaction(async (tx) => {
      await tx.employeeCompensation.updateMany({
        where: { organizationId: orgId, employeeId: emp.id, isCurrent: true },
        data: { isCurrent: false, effectiveTo: new Date(body.effectiveFrom) },
      });
      return tx.employeeCompensation.create({
        data: {
          organizationId: orgId,
          employeeId: emp.id,
          salaryStructureId: body.salaryStructureId ?? null,
          baseSalaryMonthly: new Prisma.Decimal(body.baseSalaryMonthly),
          currency: body.currency,
          effectiveFrom: new Date(body.effectiveFrom),
          isCurrent: true,
        },
      });
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: 'COMPENSATION_UPDATED',
      resourceType: 'EmployeeCompensation',
      resourceId: updated.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/components', requirePermission(PermissionCode.PAYROLL_COMPONENT_MANAGE, PermissionCode.PAYROLL_COMPENSATION_READ), async (req, res, next) => {
  try {
    const items = await prisma.salaryComponent.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { code: 'asc' },
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/periods', requirePermission(PermissionCode.PAYROLL_PERIOD_MANAGE, PermissionCode.PAYROLL_COMPENSATION_READ), async (req, res, next) => {
  try {
    const periods = await prisma.payrollPeriod.findMany({
      where: { organizationId: req.user!.orgId },
      include: { payrollRuns: { orderBy: { createdAt: 'desc' }, take: 5 } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    return sendSuccess(res, periods);
  } catch (err) {
    next(err);
  }
});

payrollRouter.post('/periods', requirePermission(PermissionCode.PAYROLL_PERIOD_MANAGE), async (req, res, next) => {
  try {
    const body = createPayrollPeriodSchema.parse(req.body);
    const created = await prisma.payrollPeriod.create({
      data: {
        organizationId: req.user!.orgId,
        name: body.name,
        year: body.year,
        month: body.month,
        startDate: new Date(body.startDate),
        endDate: new Date(body.endDate),
        payDate: new Date(body.payDate),
        currency: body.currency,
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/runs', requirePermission(PermissionCode.PAYROLL_COMPENSATION_READ), async (req, res, next) => {
  try {
    const runs = await prisma.payrollRun.findMany({
      where: { organizationId: req.user!.orgId },
      include: {
        payrollPeriod: true,
        ruleVersion: { select: { versionCode: true, name: true } },
        approvals: true,
        bankExports: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, runs);
  } catch (err) {
    next(err);
  }
});

payrollRouter.get('/runs/:id', requirePermission(PermissionCode.PAYROLL_COMPENSATION_READ), async (req, res, next) => {
  try {
    const run = await prisma.payrollRun.findFirst({
      where: { id: String(req.params.id), organizationId: req.user!.orgId },
      include: {
        payrollPeriod: true,
        ruleVersion: true,
        approvals: true,
        bankExports: true,
        entries: {
          include: {
            employee: { select: { employeeCode: true, firstName: true, lastName: true, jobTitle: true } },
            lineItems: true,
          },
          orderBy: { employee: { employeeCode: 'asc' } },
        },
        adjustments: true,
      },
    });
    if (!run) throw new AppError(404, 'NOT_FOUND', 'Payroll run not found');
    return sendSuccess(res, run);
  } catch (err) {
    next(err);
  }
});

payrollRouter.post('/runs/execute', requirePermission(PermissionCode.PAYROLL_RUN_EXECUTE), async (req, res, next) => {
  try {
    const body = executePayrollRunSchema.parse(req.body);
    const result = await executePayrollRun({
      organizationId: req.user!.orgId,
      payrollPeriodId: body.payrollPeriodId,
      ruleVersionCode: body.ruleVersionCode,
      idempotencyKey: body.idempotencyKey,
      actorUserId: req.user!.sub,
      notes: body.notes,
    });
    await writeAuditLog({
      organizationId: req.user!.orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: result.idempotentReplay ? 'PAYROLL_RUN_IDEMPOTENT_REPLAY' : 'PAYROLL_RUN_EXECUTED',
      resourceType: 'PayrollRun',
      resourceId: result.run?.id,
      correlationId: req.correlationId,
      metadata: { idempotencyKey: body.idempotencyKey, snapshotHash: result.run?.inputSnapshotHash },
    });
    return sendSuccess(res, result, result.idempotentReplay ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

payrollRouter.post('/runs/:id/transition', requirePermission(PermissionCode.PAYROLL_RUN_REVIEW, PermissionCode.PAYROLL_RUN_APPROVE, PermissionCode.PAYROLL_RUN_FINALIZE), async (req, res, next) => {
  try {
    const targetStage = String(req.body?.stage ?? '').toUpperCase() as 'REVIEWED' | 'APPROVED' | 'FINALIZED';
    if (!['REVIEWED', 'APPROVED', 'FINALIZED'].includes(targetStage)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'stage must be REVIEWED, APPROVED, or FINALIZED');
    }
    const updated = await transitionPayrollRun({
      organizationId: req.user!.orgId,
      payrollRunId: String(req.params.id),
      targetStage,
      actorUserId: req.user!.sub,
      comment: req.body?.comment,
    });
    await writeAuditLog({
      organizationId: req.user!.orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: `PAYROLL_RUN_${targetStage}`,
      resourceType: 'PayrollRun',
      resourceId: updated.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

payrollRouter.post('/runs/:id/mock-export', requirePermission(PermissionCode.PAYROLL_EXPORT_MOCK), async (req, res, next) => {
  try {
    const exportKey = String(req.body?.exportKey ?? `export-${String(req.params.id)}`);
    const result = await generateIdempotentMockBankExport({
      organizationId: req.user!.orgId,
      payrollRunId: String(req.params.id),
      exportKey,
      actorUserId: req.user!.sub,
    });
    return sendSuccess(res, result, result.idempotentReplay ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

payrollRouter.post('/adjustments', requirePermission(PermissionCode.PAYROLL_ADJUSTMENT_CREATE), async (req, res, next) => {
  try {
    const body = createPayrollAdjustmentSchema.parse(req.body);
    const created = await prisma.payrollAdjustment.create({
      data: {
        organizationId: req.user!.orgId,
        payrollRunId: body.payrollRunId,
        employeeId: body.employeeId,
        adjustmentType: body.adjustmentType,
        amount: new Prisma.Decimal(body.amount),
        description: body.description,
        createdById: req.user!.sub,
        status: 'PENDING',
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});
