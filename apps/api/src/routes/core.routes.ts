import { Router } from 'express';
import { prisma } from '@peoplecore/database';
import {
  PermissionCode,
  attendanceCorrectionSchema,
  canAccessAllSalaries,
  clockEventSchema,
  createDepartmentSchema,
  createEmployeeSchema,
  createGoalSchema,
  createHolidaySchema,
  createLeaveRequestSchema,
  createShiftSchema,
  paginationQuerySchema,
  reviewDecisionSchema,
  submitReviewSchema,
  updateEmployeeSchema,
} from '@peoplecore/shared';
import { AppError } from '../lib/errors.js';
import { persistDocumentBytes } from '../lib/integrations.js';
import { requireAuth, requirePermission, sendSuccess, writeAuditLog } from '../middleware/auth.js';
import { recordClockEvent } from '../services/attendance.service.js';
import { createLeaveRequestTx, decideLeaveRequestTx } from '../services/leave.service.js';

export const coreRouter = Router();
coreRouter.use(requireAuth);

// --- Dashboard (real backend queries, role-aware salary visibility) ---
coreRouter.get('/dashboard', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const role = req.user!.role;
    const employeeId = req.user!.employeeId;
    const allowPayrollTotal = canAccessAllSalaries(req.user!.permissions);

    const [
      totalEmployees,
      departments,
      pendingLeaveCount,
      pendingCorrCount,
      upcomingHolidays,
      recentAudits,
      latestRun,
      attendanceGrouped,
    ] = await Promise.all([
      prisma.employee.count({ where: { organizationId: orgId, employmentStatus: { not: 'TERMINATED' } } }),
      prisma.department.findMany({
        where: { organizationId: orgId },
        include: { _count: { select: { employees: true } } },
      }),
      prisma.leaveRequest.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      prisma.attendanceCorrection.count({ where: { organizationId: orgId, status: 'PENDING' } }),
      prisma.holiday.findMany({
        where: { calendar: { organizationId: orgId }, date: { gte: new Date('2026-01-01') } },
        orderBy: { date: 'asc' },
        take: 6,
      }),
      prisma.auditLog.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        select: { id: true, action: true, resourceType: true, outcome: true, actorRole: true, createdAt: true },
      }),
      allowPayrollTotal
        ? prisma.payrollRun.findFirst({
            where: { organizationId: orgId },
            orderBy: { createdAt: 'desc' },
            include: { payrollPeriod: true },
          })
        : Promise.resolve(null),
      prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: { organizationId: orgId },
        _count: { _all: true },
      }),
    ]);

    // Attendance trend by recent dates
    const trendRaw = await prisma.attendanceRecord.groupBy({
      by: ['workDate', 'status'],
      where: { organizationId: orgId },
      _count: { _all: true },
      orderBy: { workDate: 'desc' },
      take: 30,
    });

    const trendMap = new Map<string, { date: string; present: number; absent: number }>();
    for (const row of trendRaw) {
      const ds = row.workDate.toISOString().slice(0, 10);
      const entry = trendMap.get(ds) ?? { date: ds, present: 0, absent: 0 };
      if (row.status === 'PRESENT') entry.present += row._count._all;
      if (row.status === 'ABSENT') entry.absent += row._count._all;
      trendMap.set(ds, entry);
    }

    const totalAtt = attendanceGrouped.reduce((acc, g) => acc + g._count._all, 0);
    const presentAtt = attendanceGrouped.find((g) => g.status === 'PRESENT')?._count._all ?? 0;
    const attendanceRate = totalAtt > 0 ? Number(((presentAtt / totalAtt) * 100).toFixed(1)) : 0;
    const onLeaveCount = await prisma.leaveRequest.count({
      where: { organizationId: orgId, status: 'APPROVED' },
    });

    const myBalances = employeeId
      ? await prisma.leaveBalance.findMany({
          where: { organizationId: orgId, employeeId, year: 2026 },
          include: { leaveType: true },
        })
      : [];

    return sendSuccess(res, {
      role,
      kpis: {
        totalEmployees,
        presentToday: Math.round((totalEmployees * attendanceRate) / 100),
        onLeave: onLeaveCount,
        attendanceRatePct: attendanceRate,
        pendingApprovals: pendingLeaveCount + pendingCorrCount,
        monthlyPayrollTotal: allowPayrollTotal && latestRun ? latestRun.totalNet.toFixed(2) : null,
        payrollCurrency: allowPayrollTotal && latestRun ? latestRun.currency : null,
        payrollStatus: latestRun?.status ?? (allowPayrollTotal ? 'NOT_STARTED' : 'RESTRICTED'),
      },
      departmentDistribution: departments.map((d) => ({
        name: d.name,
        code: d.code,
        count: d._count.employees,
      })),
      attendanceTrend: Array.from(trendMap.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-10),
      upcomingHolidays,
      recentActivities: recentAudits,
      myLeaveBalances: myBalances.map((b) => ({
        code: b.leaveType.code,
        name: b.leaveType.name,
        remainingDays: Number(b.remainingDays),
        pendingDays: Number(b.pendingDays),
        allocatedDays: Number(b.allocatedDays),
        colorHex: b.leaveType.colorHex,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// --- Organizations & Departments ---
coreRouter.get('/organizations/current', async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.user!.orgId } });
    return sendSuccess(res, org);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/departments', async (req, res, next) => {
  try {
    const depts = await prisma.department.findMany({
      where: { organizationId: req.user!.orgId },
      include: { _count: { select: { employees: true } } },
      orderBy: { name: 'asc' },
    });
    return sendSuccess(res, depts);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/departments', requirePermission(PermissionCode.HR_DEPARTMENT_WRITE, PermissionCode.ADMIN_ORG_MANAGE), async (req, res, next) => {
  try {
    const body = createDepartmentSchema.parse(req.body);
    const created = await prisma.department.create({
      data: {
        organizationId: req.user!.orgId,
        name: body.name,
        code: body.code,
        description: body.description,
        parentDepartmentId: body.parentDepartmentId ?? null,
        headEmployeeId: body.headEmployeeId ?? null,
      },
    });
    await writeAuditLog({
      organizationId: req.user!.orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: 'DEPARTMENT_CREATED',
      resourceType: 'Department',
      resourceId: created.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

// --- Employees & Lifecycle ---
coreRouter.get('/employees', async (req, res, next) => {
  try {
    const { page, limit, search } = paginationQuerySchema.parse(req.query);
    const orgId = req.user!.orgId;
    const role = req.user!.role;

    const where: Record<string, unknown> = { organizationId: orgId };
    if (role === 'EMPLOYEE') {
      where.id = req.user!.employeeId ?? '00000000-0000-0000-0000-000000000000';
    } else if (role === 'MANAGER' && req.user!.employeeId) {
      const subs = await prisma.reportingRelationship.findMany({
        where: { organizationId: orgId, managerId: req.user!.employeeId, effectiveTo: null },
        select: { employeeId: true },
      });
      where.id = { in: [req.user!.employeeId, ...subs.map((s) => s.employeeId)] };
    }

    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { employeeCode: { contains: search, mode: 'insensitive' } },
        { jobTitle: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.employee.findMany({
        where: where as object,
        include: {
          department: { select: { id: true, name: true, code: true } },
          managerLinks: {
            where: { effectiveTo: null },
            include: { manager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } } },
          },
        },
        orderBy: { employeeCode: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.employee.count({ where: where as object }),
    ]);

    // Explicitly NO salary fields ever returned in employee directory responses
    return sendSuccess(res, items, 200, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/employees', requirePermission(PermissionCode.HR_EMPLOYEE_WRITE), async (req, res, next) => {
  try {
    const body = createEmployeeSchema.parse(req.body);
    const orgId = req.user!.orgId;

    const dept = await prisma.department.findFirst({ where: { id: body.departmentId, organizationId: orgId } });
    if (!dept) throw new AppError(404, 'NOT_FOUND', 'Department not found in organization');

    const created = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.create({
        data: {
          organizationId: orgId,
          departmentId: body.departmentId,
          employeeCode: body.employeeCode,
          firstName: body.firstName,
          lastName: body.lastName,
          email: body.email.toLowerCase(),
          phone: body.phone,
          jobTitle: body.jobTitle,
          location: body.location,
          workTimezone: body.workTimezone,
          employmentType: body.employmentType,
          employmentStatus: 'ONBOARDING',
          hireDate: new Date(body.hireDate),
        },
      });

      if (body.managerId) {
        if (body.managerId === emp.id) throw new AppError(400, 'VALIDATION_ERROR', 'Employee cannot report to themselves');
        await tx.reportingRelationship.create({
          data: { organizationId: orgId, employeeId: emp.id, managerId: body.managerId, effectiveFrom: new Date(body.hireDate) },
        });
      }

      // Default onboarding checklist
      await tx.onboardingChecklist.createMany({
        data: [
          { organizationId: orgId, employeeId: emp.id, title: 'Account & Email Provisioning', category: 'IT' },
          { organizationId: orgId, employeeId: emp.id, title: 'HR Policy Acknowledgement', category: 'COMPLIANCE' },
          { organizationId: orgId, employeeId: emp.id, title: 'Shift Assignment Confirmation', category: 'OPERATIONS' },
        ],
      });

      return emp;
    });

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: 'EMPLOYEE_CREATED',
      resourceType: 'Employee',
      resourceId: created.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.patch('/employees/:id', requirePermission(PermissionCode.HR_EMPLOYEE_WRITE, PermissionCode.HR_LIFECYCLE_MANAGE), async (req, res, next) => {
  try {
    const body = updateEmployeeSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const empId = String(req.params.id);
    const emp = await prisma.employee.findFirst({ where: { id: empId, organizationId: orgId } });
    if (!emp) throw new AppError(404, 'NOT_FOUND', 'Employee not found');

    // Reporting cycle check
    if (body.managerId) {
      if (body.managerId === emp.id) throw new AppError(400, 'VALIDATION_ERROR', 'Self-reporting cycle prohibited');
      let cursor: string | null = body.managerId;
      let hops = 0;
      while (cursor && hops < 15) {
        const rel: { managerId: string } | null = await prisma.reportingRelationship.findFirst({
          where: { organizationId: orgId, employeeId: cursor, effectiveTo: null },
          select: { managerId: true },
        });
        if (!rel) break;
        if (rel.managerId === emp.id) {
          throw new AppError(400, 'CONFLICT', 'Invalid reporting hierarchy: cycle detected');
        }
        cursor = rel.managerId;
        hops += 1;
      }
    }

    const updated = await prisma.employee.update({
      where: { id: emp.id },
      data: {
        firstName: body.firstName,
        lastName: body.lastName,
        phone: body.phone,
        jobTitle: body.jobTitle,
        departmentId: body.departmentId,
        employmentStatus: body.employmentStatus,
        workTimezone: body.workTimezone,
        location: body.location,
        terminationDate: body.employmentStatus === 'TERMINATED' ? new Date() : undefined,
      },
    });

    // Security requirement: immediately revoke all active sessions on termination!
    if (body.employmentStatus === 'TERMINATED' && emp.userId) {
      await prisma.session.updateMany({
        where: { userId: emp.userId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'EMPLOYEE_OFFBOARDED_TERMINATED' },
      });
      await prisma.refreshToken.updateMany({
        where: { userId: emp.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await writeAuditLog({
      organizationId: orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: body.employmentStatus === 'TERMINATED' ? 'EMPLOYEE_TERMINATED_SESSIONS_REVOKED' : 'EMPLOYEE_UPDATED',
      resourceType: 'Employee',
      resourceId: emp.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/onboarding', requirePermission(PermissionCode.HR_LIFECYCLE_MANAGE, PermissionCode.HR_EMPLOYEE_READ), async (req, res, next) => {
  try {
    const items = await prisma.onboardingChecklist.findMany({
      where: { organizationId: req.user!.orgId },
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, jobTitle: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/offboarding', requirePermission(PermissionCode.HR_LIFECYCLE_MANAGE, PermissionCode.HR_EMPLOYEE_READ), async (req, res, next) => {
  try {
    const items = await prisma.offboardingChecklist.findMany({
      where: { organizationId: req.user!.orgId },
      include: { employee: { select: { id: true, firstName: true, lastName: true, employeeCode: true, jobTitle: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

// --- Shifts & Holidays ---
coreRouter.get('/shifts', async (req, res, next) => {
  try {
    const shifts = await prisma.shift.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { startTime: 'asc' },
    });
    return sendSuccess(res, shifts);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/shifts', requirePermission(PermissionCode.HR_SHIFT_MANAGE), async (req, res, next) => {
  try {
    const body = createShiftSchema.parse(req.body);
    const created = await prisma.shift.create({ data: { organizationId: req.user!.orgId, ...body } });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/holidays', async (req, res, next) => {
  try {
    const holidays = await prisma.holiday.findMany({
      where: { calendar: { organizationId: req.user!.orgId } },
      include: { calendar: { select: { name: true, year: true } } },
      orderBy: { date: 'asc' },
    });
    return sendSuccess(res, holidays);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/holidays', requirePermission(PermissionCode.HR_HOLIDAY_MANAGE), async (req, res, next) => {
  try {
    const body = createHolidaySchema.parse(req.body);
    const cal = await prisma.holidayCalendar.findFirst({ where: { id: body.calendarId, organizationId: req.user!.orgId } });
    if (!cal) throw new AppError(404, 'NOT_FOUND', 'Holiday calendar not found');
    const created = await prisma.holiday.create({
      data: { calendarId: body.calendarId, name: body.name, date: new Date(body.date), isOptional: body.isOptional, description: body.description },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

// --- Attendance ---
coreRouter.post('/attendance/clock', async (req, res, next) => {
  try {
    if (!req.user!.employeeId) throw new AppError(400, 'VALIDATION_ERROR', 'User is not linked to an employee record');
    const body = clockEventSchema.parse(req.body);
    const result = await recordClockEvent({
      organizationId: req.user!.orgId,
      employeeId: req.user!.employeeId,
      ...body,
    });
    return sendSuccess(res, result, result.duplicate ? 200 : 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/attendance', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const scope = String(req.query.scope ?? 'me');
    const where: Record<string, unknown> = { organizationId: orgId };
    if (scope === 'me' || req.user!.role === 'EMPLOYEE') {
      where.employeeId = req.user!.employeeId ?? '00000000-0000-0000-0000-000000000000';
    } else if (scope === 'team' && req.user!.role === 'MANAGER' && req.user!.employeeId) {
      const subs = await prisma.reportingRelationship.findMany({
        where: { organizationId: orgId, managerId: req.user!.employeeId, effectiveTo: null },
        select: { employeeId: true },
      });
      where.employeeId = { in: subs.map((s) => s.employeeId) };
    }

    const records = await prisma.attendanceRecord.findMany({
      where: where as object,
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
      take: 60,
    });
    return sendSuccess(res, records);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/attendance/corrections', async (req, res, next) => {
  try {
    if (!req.user!.employeeId) throw new AppError(400, 'VALIDATION_ERROR', 'Employee profile required');
    const body = attendanceCorrectionSchema.parse(req.body);
    const created = await prisma.attendanceCorrection.create({
      data: {
        organizationId: req.user!.orgId,
        employeeId: req.user!.employeeId,
        workDate: new Date(body.workDate),
        requestedClockIn: body.requestedClockIn ? new Date(body.requestedClockIn) : null,
        requestedClockOut: body.requestedClockOut ? new Date(body.requestedClockOut) : null,
        reason: body.reason,
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/attendance/corrections', async (req, res, next) => {
  try {
    const where: Record<string, unknown> = { organizationId: req.user!.orgId };
    if (req.user!.role === 'EMPLOYEE') {
      where.employeeId = req.user!.employeeId ?? '00000000-0000-0000-0000-000000000000';
    }
    const items = await prisma.attendanceCorrection.findMany({
      where: where as object,
      include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/attendance/corrections/:id/decide', requirePermission(PermissionCode.TEAM_ATTENDANCE_APPROVE), async (req, res, next) => {
  try {
    const body = reviewDecisionSchema.parse(req.body);
    const existing = await prisma.attendanceCorrection.findFirst({
      where: { id: String(req.params.id), organizationId: req.user!.orgId },
    });
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Correction request not found');
    const updated = await prisma.attendanceCorrection.update({
      where: { id: existing.id },
      data: { status: body.decision, reviewComment: body.comment, reviewedById: req.user!.sub, reviewedAt: new Date() },
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

// --- Leave ---
coreRouter.get('/leave/types', async (req, res, next) => {
  try {
    const types = await prisma.leaveType.findMany({
      where: { organizationId: req.user!.orgId },
      include: { policies: true },
      orderBy: { code: 'asc' },
    });
    return sendSuccess(res, types);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/leave/balances', async (req, res, next) => {
  try {
    if (!req.user!.employeeId) return sendSuccess(res, []);
    const balances = await prisma.leaveBalance.findMany({
      where: { organizationId: req.user!.orgId, employeeId: req.user!.employeeId, year: 2026 },
      include: { leaveType: true },
      orderBy: { leaveType: { code: 'asc' } },
    });
    return sendSuccess(res, balances);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/leave/requests', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const scope = String(req.query.scope ?? 'me');
    const where: Record<string, unknown> = { organizationId: orgId };
    if (scope === 'me' || req.user!.role === 'EMPLOYEE') {
      where.employeeId = req.user!.employeeId ?? '00000000-0000-0000-0000-000000000000';
    }
    const items = await prisma.leaveRequest.findMany({
      where: where as object,
      include: {
        leaveType: true,
        employee: { select: { firstName: true, lastName: true, employeeCode: true } },
        approvalSteps: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/leave/requests', async (req, res, next) => {
  try {
    if (!req.user!.employeeId) throw new AppError(400, 'VALIDATION_ERROR', 'Employee record required');
    const body = createLeaveRequestSchema.parse(req.body);
    const created = await createLeaveRequestTx({
      organizationId: req.user!.orgId,
      employeeId: req.user!.employeeId,
      actorUserId: req.user!.sub,
      ...body,
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/leave/requests/:id/decide', requirePermission(PermissionCode.TEAM_LEAVE_APPROVE), async (req, res, next) => {
  try {
    const body = reviewDecisionSchema.parse(req.body);
    const updated = await decideLeaveRequestTx({
      organizationId: req.user!.orgId,
      leaveRequestId: String(req.params.id),
      approverUserId: req.user!.sub,
      decision: body.decision,
      comment: body.comment,
    });
    await writeAuditLog({
      organizationId: req.user!.orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: `LEAVE_REQUEST_${body.decision}`,
      resourceType: 'LeaveRequest',
      resourceId: updated.id,
      correlationId: req.correlationId,
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

// --- Performance ---
coreRouter.get('/performance', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const isSelf = req.user!.role === 'EMPLOYEE';
    const [cycles, goals, reviews] = await Promise.all([
      prisma.performanceCycle.findMany({ where: { organizationId: orgId }, orderBy: { startDate: 'desc' } }),
      prisma.performanceGoal.findMany({
        where: {
          cycle: { organizationId: orgId },
          ...(isSelf && req.user!.employeeId ? { employeeId: req.user!.employeeId } : {}),
        },
        include: { employee: { select: { firstName: true, lastName: true, employeeCode: true } } },
        take: 40,
      }),
      prisma.performanceReview.findMany({
        where: {
          cycle: { organizationId: orgId },
          ...(isSelf && req.user!.employeeId ? { employeeId: req.user!.employeeId } : {}),
        },
        include: {
          employee: { select: { firstName: true, lastName: true } },
          reviewer: { select: { firstName: true, lastName: true } },
        },
        take: 40,
      }),
    ]);
    return sendSuccess(res, { cycles, goals, reviews });
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/performance/goals', async (req, res, next) => {
  try {
    const body = createGoalSchema.parse(req.body);
    const targetEmpId = body.employeeId ?? req.user!.employeeId;
    if (!targetEmpId) throw new AppError(400, 'VALIDATION_ERROR', 'employeeId required');
    const created = await prisma.performanceGoal.create({
      data: {
        cycleId: body.cycleId,
        employeeId: targetEmpId,
        title: body.title,
        description: body.description,
        targetMetric: body.targetMetric,
        weightPercent: body.weightPercent,
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/performance/reviews', requirePermission(PermissionCode.TEAM_PERFORMANCE_REVIEW, PermissionCode.HR_PERFORMANCE_MANAGE), async (req, res, next) => {
  try {
    if (!req.user!.employeeId) throw new AppError(400, 'VALIDATION_ERROR', 'Reviewer employee record required');
    const body = submitReviewSchema.parse(req.body);
    const created = await prisma.performanceReview.upsert({
      where: {
        cycleId_employeeId_reviewerId: {
          cycleId: body.cycleId,
          employeeId: body.employeeId,
          reviewerId: req.user!.employeeId,
        },
      },
      update: { rating: body.rating, summary: body.summary, strengths: body.strengths, improvements: body.improvements },
      create: {
        cycleId: body.cycleId,
        employeeId: body.employeeId,
        reviewerId: req.user!.employeeId,
        rating: body.rating,
        summary: body.summary,
        strengths: body.strengths,
        improvements: body.improvements,
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

// --- Documents & Notifications ---
coreRouter.get('/documents', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const role = req.user!.role;
    const where: Record<string, unknown> = { organizationId: orgId, isDeleted: false };
    if (role === 'EMPLOYEE') {
      where.OR = [
        { scope: 'POLICY_PUBLIC' },
        { employeeId: req.user!.employeeId ?? '00000000-0000-0000-0000-000000000000' },
      ];
    }
    const docs = await prisma.employeeDocument.findMany({ where: where as object, orderBy: { createdAt: 'desc' } });
    return sendSuccess(res, docs);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/documents', requirePermission(PermissionCode.HR_DOCUMENT_MANAGE), async (req, res, next) => {
  try {
    const title = String(req.body?.title ?? '').trim();
    const contentText = String(req.body?.contentText ?? '').trim();
    const scope = (req.body?.scope ?? 'POLICY_PUBLIC') as 'PERSONAL' | 'HR_ONLY' | 'POLICY_PUBLIC' | 'PAYSLIP';
    if (!title || !contentText) throw new AppError(400, 'VALIDATION_ERROR', 'title and contentText required');
    const storageKey = `doc-${Date.now()}.txt`;
    const buf = Buffer.from(contentText, 'utf-8');
    const { checksumSha256 } = await persistDocumentBytes(storageKey, buf);
    const created = await prisma.employeeDocument.create({
      data: {
        organizationId: req.user!.orgId,
        employeeId: req.body?.employeeId ?? null,
        title,
        fileName: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.txt`,
        mimeType: 'text/plain',
        sizeBytes: buf.length,
        storageKey,
        scope,
        checksumSha256,
        uploadedById: req.user!.sub,
      },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

coreRouter.get('/notifications', async (req, res, next) => {
  try {
    const items = await prisma.notification.findMany({
      where: { organizationId: req.user!.orgId, userId: req.user!.sub },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
    return sendSuccess(res, items);
  } catch (err) {
    next(err);
  }
});

coreRouter.post('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.sub },
      data: { isRead: true },
    });
    return sendSuccess(res, { read: true });
  } catch (err) {
    next(err);
  }
});
