import { prisma, Prisma } from '@peoplecore/database';
import { AppError } from '../lib/errors.js';
import { sendMockEmail, syncMockCalendarEvent } from '../lib/integrations.js';

export function computeRequestedDays(startDateStr: string, endDateStr: string, isHalfDay: boolean): number {
  const start = new Date(`${startDateStr}T00:00:00Z`);
  const end = new Date(`${endDateStr}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid leave dates');
  }
  if (end < start) {
    throw new AppError(400, 'VALIDATION_ERROR', 'End date cannot precede start date');
  }
  if (isHalfDay) {
    if (startDateStr !== endDateStr) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Half-day leave must be on a single date');
    }
    return 0.5;
  }
  let days = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) days += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days > 0 ? days : 1;
}

export async function createLeaveRequestTx(params: {
  organizationId: string;
  employeeId: string;
  actorUserId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDaySession?: 'FIRST_HALF' | 'SECOND_HALF' | null;
  reason: string;
  idempotencyKey?: string;
  source?: 'WEB' | 'AGENT';
}) {
  if (params.idempotencyKey) {
    const existing = await prisma.leaveRequest.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: params.organizationId,
          idempotencyKey: params.idempotencyKey,
        },
      },
      include: { leaveType: true, approvalSteps: true },
    });
    if (existing) return existing;
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: params.leaveTypeId, organizationId: params.organizationId },
  });
  if (!leaveType) throw new AppError(404, 'NOT_FOUND', 'Leave type not found');

  const totalDays = computeRequestedDays(params.startDate, params.endDate, params.isHalfDay);
  const startDt = new Date(params.startDate);
  const endDt = new Date(params.endDate);
  const year = startDt.getUTCFullYear();

  const request = await prisma.$transaction(async (tx) => {
    // Overlap check inside transaction
    const overlap = await tx.leaveRequest.findFirst({
      where: {
        organizationId: params.organizationId,
        employeeId: params.employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        AND: [{ startDate: { lte: endDt } }, { endDate: { gte: startDt } }],
      },
    });
    if (overlap) {
      throw new AppError(409, 'CONFLICT', 'Overlapping pending or approved leave request exists for selected dates');
    }

    // Lock balance row FOR UPDATE to prevent concurrent negative balance races
    const locked = await tx.$queryRaw<Array<{ id: string; remainingDays: Prisma.Decimal; pendingDays: Prisma.Decimal }>>`
      SELECT id, "remainingDays", "pendingDays"
      FROM "LeaveBalance"
      WHERE "organizationId" = ${params.organizationId}::uuid
        AND "employeeId" = ${params.employeeId}::uuid
        AND "leaveTypeId" = ${params.leaveTypeId}::uuid
        AND "year" = ${year}
      FOR UPDATE
    `;

    const balance = locked[0];
    if (!balance) {
      throw new AppError(404, 'NOT_FOUND', `Leave balance not configured for ${leaveType.code} in ${year}`);
    }

    const remaining = Number(balance.remainingDays);
    if (leaveType.isPaid && remaining < totalDays) {
      throw new AppError(
        409,
        'INSUFFICIENT_LEAVE_BALANCE',
        `Insufficient ${leaveType.code} balance: ${remaining.toFixed(2)} available, ${totalDays.toFixed(2)} requested`
      );
    }

    const newRemaining = leaveType.isPaid ? Math.max(0, remaining - totalDays) : remaining;
    const newPending = Number(balance.pendingDays) + totalDays;

    await tx.leaveBalance.update({
      where: { id: balance.id },
      data: {
        pendingDays: new Prisma.Decimal(newPending.toFixed(2)),
        remainingDays: new Prisma.Decimal(newRemaining.toFixed(2)),
        version: { increment: 1 },
      },
    });

    const created = await tx.leaveRequest.create({
      data: {
        organizationId: params.organizationId,
        employeeId: params.employeeId,
        leaveTypeId: params.leaveTypeId,
        startDate: startDt,
        endDate: endDt,
        totalDays: new Prisma.Decimal(totalDays.toFixed(2)),
        isHalfDay: params.isHalfDay,
        halfDaySession: params.halfDaySession ?? null,
        reason: params.reason,
        status: 'PENDING',
        idempotencyKey: params.idempotencyKey ?? null,
        source: params.source ?? 'WEB',
        approvalSteps: {
          create: {
            stepOrder: 1,
            approverRole: 'MANAGER',
            status: 'PENDING',
          },
        },
      },
      include: { leaveType: true, approvalSteps: true },
    });

    await tx.leaveLedger.create({
      data: {
        organizationId: params.organizationId,
        employeeId: params.employeeId,
        leaveTypeId: params.leaveTypeId,
        leaveRequestId: created.id,
        year,
        deltaDays: new Prisma.Decimal((-totalDays).toFixed(2)),
        balanceAfter: new Prisma.Decimal(newRemaining.toFixed(2)),
        reason: 'REQUEST_HOLD',
        notes: `Reserved for leave request (${params.startDate} to ${params.endDate})`,
        actorUserId: params.actorUserId,
      },
    });

    return created;
  });

  // Non-blocking mock notifications
  await sendMockEmail({
    organizationId: params.organizationId,
    to: 'manager@peoplecore.demo',
    subject: `Leave Request Pending (${params.startDate} to ${params.endDate})`,
    bodyPreview: `Leave request ${request.id} requires approval.`,
    idempotencyKey: `leave-req-email-${request.id}`,
  }).catch(() => undefined);

  return request;
}

export async function decideLeaveRequestTx(params: {
  organizationId: string;
  leaveRequestId: string;
  approverUserId: string;
  decision: 'APPROVED' | 'REJECTED';
  comment?: string;
}) {
  const result = await prisma.$transaction(async (tx) => {
    const reqLocked = await tx.$queryRaw<Array<{
      id: string;
      employeeId: string;
      leaveTypeId: string;
      totalDays: Prisma.Decimal;
      status: string;
      startDate: Date;
      endDate: Date;
    }>>`
      SELECT id, "employeeId", "leaveTypeId", "totalDays", status, "startDate", "endDate"
      FROM "LeaveRequest"
      WHERE id = ${params.leaveRequestId}::uuid
        AND "organizationId" = ${params.organizationId}::uuid
      FOR UPDATE
    `;

    const reqRow = reqLocked[0];
    if (!reqRow) throw new AppError(404, 'NOT_FOUND', 'Leave request not found');
    if (reqRow.status !== 'PENDING') {
      throw new AppError(409, 'CONFLICT', `Leave request is already ${reqRow.status}`);
    }

    const year = new Date(reqRow.startDate).getUTCFullYear();
    const balLocked = await tx.$queryRaw<Array<{
      id: string;
      usedDays: Prisma.Decimal;
      pendingDays: Prisma.Decimal;
      remainingDays: Prisma.Decimal;
    }>>`
      SELECT id, "usedDays", "pendingDays", "remainingDays"
      FROM "LeaveBalance"
      WHERE "organizationId" = ${params.organizationId}::uuid
        AND "employeeId" = ${reqRow.employeeId}::uuid
        AND "leaveTypeId" = ${reqRow.leaveTypeId}::uuid
        AND "year" = ${year}
      FOR UPDATE
    `;
    const bal = balLocked[0];
    if (!bal) throw new AppError(404, 'NOT_FOUND', 'Leave balance not found');

    const totalDays = Number(reqRow.totalDays);
    const pendingAfter = Math.max(0, Number(bal.pendingDays) - totalDays);

    if (params.decision === 'APPROVED') {
      const usedAfter = Number(bal.usedDays) + totalDays;
      await tx.leaveBalance.update({
        where: { id: bal.id },
        data: {
          pendingDays: new Prisma.Decimal(pendingAfter.toFixed(2)),
          usedDays: new Prisma.Decimal(usedAfter.toFixed(2)),
          version: { increment: 1 },
        },
      });
      await tx.leaveLedger.create({
        data: {
          organizationId: params.organizationId,
          employeeId: reqRow.employeeId,
          leaveTypeId: reqRow.leaveTypeId,
          leaveRequestId: reqRow.id,
          year,
          deltaDays: new Prisma.Decimal('0.00'),
          balanceAfter: bal.remainingDays,
          reason: 'APPROVAL_DEBIT',
          notes: `Converted pending hold (${totalDays.toFixed(2)} days) to used leave`,
          actorUserId: params.approverUserId,
        },
      });
    } else {
      const remainingAfter = Number(bal.remainingDays) + totalDays;
      await tx.leaveBalance.update({
        where: { id: bal.id },
        data: {
          pendingDays: new Prisma.Decimal(pendingAfter.toFixed(2)),
          remainingDays: new Prisma.Decimal(remainingAfter.toFixed(2)),
          version: { increment: 1 },
        },
      });
      await tx.leaveLedger.create({
        data: {
          organizationId: params.organizationId,
          employeeId: reqRow.employeeId,
          leaveTypeId: reqRow.leaveTypeId,
          leaveRequestId: reqRow.id,
          year,
          deltaDays: new Prisma.Decimal(totalDays.toFixed(2)),
          balanceAfter: new Prisma.Decimal(remainingAfter.toFixed(2)),
          reason: 'CANCELLATION_CREDIT',
          notes: `Credited back rejected leave hold (${totalDays.toFixed(2)} days)`,
          actorUserId: params.approverUserId,
        },
      });
    }

    await tx.approvalStep.updateMany({
      where: { leaveRequestId: reqRow.id, stepOrder: 1 },
      data: {
        status: params.decision,
        approverUserId: params.approverUserId,
        comment: params.comment ?? null,
        decidedAt: new Date(),
      },
    });

    return tx.leaveRequest.update({
      where: { id: reqRow.id },
      data: { status: params.decision },
      include: { leaveType: true, approvalSteps: true },
    });
  });

  if (params.decision === 'APPROVED') {
    await syncMockCalendarEvent(
      params.organizationId,
      `Approved Leave (${result.leaveType.code})`,
      result.startDate.toISOString().slice(0, 10),
      result.endDate.toISOString().slice(0, 10),
      `leave-cal-${result.id}`
    ).catch(() => undefined);
  }
  return result;
}
