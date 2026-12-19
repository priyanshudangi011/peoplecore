import { prisma } from '@peoplecore/database';
import { AppError } from '../lib/errors.js';

function getLocalDateString(date: Date, timeZone: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export async function recordClockEvent(params: {
  organizationId: string;
  employeeId: string;
  eventType: 'CLOCK_IN' | 'CLOCK_OUT';
  clientEventId: string;
  eventTime?: string;
  timezone: string;
  notes?: string;
  source: string;
}) {
  // Idempotency check: duplicate clientEventId returns existing event safely
  const existing = await prisma.attendanceEvent.findUnique({
    where: {
      organizationId_clientEventId: {
        organizationId: params.organizationId,
        clientEventId: params.clientEventId,
      },
    },
  });
  if (existing) {
    return { event: existing, duplicate: true };
  }

  const eventTimeUtc = params.eventTime ? new Date(params.eventTime) : new Date();
  if (Number.isNaN(eventTimeUtc.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid eventTime timestamp');
  }

  const assignment = await prisma.shiftAssignment.findFirst({
    where: {
      organizationId: params.organizationId,
      employeeId: params.employeeId,
      effectiveTo: null,
    },
    include: { shift: true },
  });

  const shift = assignment?.shift ?? null;
  const isOvernight = shift?.isOvernight ?? false;
  const effectiveTz = params.timezone || shift?.timezone || 'Asia/Kolkata';

  // For overnight shifts, a morning CLOCK_OUT belongs to the previous day's shift start date
  let localDateStr = getLocalDateString(eventTimeUtc, effectiveTz);
  if (params.eventType === 'CLOCK_OUT' && isOvernight) {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: effectiveTz,
      hour: '2-digit',
      hour12: false,
    }).format(eventTimeUtc);
    if (Number(hourStr) < 12) {
      const prev = new Date(`${localDateStr}T12:00:00Z`);
      prev.setUTCDate(prev.getUTCDate() - 1);
      localDateStr = prev.toISOString().slice(0, 10);
    }
  }
  const workDate = new Date(localDateStr);

  return prisma.$transaction(async (tx) => {
    const event = await tx.attendanceEvent.create({
      data: {
        organizationId: params.organizationId,
        employeeId: params.employeeId,
        eventType: params.eventType,
        eventTimeUtc,
        localDate: workDate,
        timezone: effectiveTz,
        clientEventId: params.clientEventId,
        source: params.source,
        notes: params.notes,
      },
    });

    const record = await tx.attendanceRecord.findUnique({
      where: {
        organizationId_employeeId_workDate: {
          organizationId: params.organizationId,
          employeeId: params.employeeId,
          workDate,
        },
      },
    });

    if (params.eventType === 'CLOCK_IN') {
      const updated = await tx.attendanceRecord.upsert({
        where: {
          organizationId_employeeId_workDate: {
            organizationId: params.organizationId,
            employeeId: params.employeeId,
            workDate,
          },
        },
        update: {
          clockInUtc: record?.clockInUtc ?? eventTimeUtc,
          status: 'PRESENT',
        },
        create: {
          organizationId: params.organizationId,
          employeeId: params.employeeId,
          workDate,
          shiftId: shift?.id ?? null,
          timezone: effectiveTz,
          clockInUtc: eventTimeUtc,
          isOvernightShift: isOvernight,
          status: 'PRESENT',
        },
      });
      return { event, record: updated, duplicate: false };
    }

    // CLOCK_OUT calculation
    const inTime = record?.clockInUtc ?? null;
    const workedMinutes = inTime
      ? Math.max(0, Math.round((eventTimeUtc.getTime() - inTime.getTime()) / 60000))
      : 0;
    const standardMinutes = shift?.standardMinutes ?? 480;
    const overtimeMinutes = Math.max(0, workedMinutes - standardMinutes);

    const updated = await tx.attendanceRecord.upsert({
      where: {
        organizationId_employeeId_workDate: {
          organizationId: params.organizationId,
          employeeId: params.employeeId,
          workDate,
        },
      },
      update: {
        clockOutUtc: eventTimeUtc,
        workedMinutes,
        overtimeMinutes,
        status: inTime ? 'PRESENT' : 'MISSING_CLOCK_OUT',
      },
      create: {
        organizationId: params.organizationId,
        employeeId: params.employeeId,
        workDate,
        shiftId: shift?.id ?? null,
        timezone: effectiveTz,
        clockOutUtc: eventTimeUtc,
        workedMinutes: 0,
        overtimeMinutes: 0,
        isOvernightShift: isOvernight,
        status: 'MISSING_CLOCK_OUT',
      },
    });
    return { event, record: updated, duplicate: false };
  });
}
