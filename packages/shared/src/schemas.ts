import { z } from 'zod';
import { RoleCode } from './permissions.js';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().trim().max(64).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

// Auth schemas
export const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  organizationSlug: z.string().trim().min(2).max(100).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(16).max(512).optional(),
});

// Organization & department
export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(32).regex(/^[A-Z0-9_-]+$/),
  description: z.string().trim().max(500).optional(),
  parentDepartmentId: z.string().uuid().nullable().optional(),
  headEmployeeId: z.string().uuid().nullable().optional(),
});

// Employee
export const createEmployeeSchema = z.object({
  employeeCode: z.string().trim().min(3).max(32).regex(/^[A-Z0-9-]+$/),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(32).optional(),
  jobTitle: z.string().trim().min(2).max(120),
  departmentId: z.string().uuid(),
  managerId: z.string().uuid().nullable().optional(),
  employmentType: z.enum(['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN']).default('FULL_TIME'),
  workTimezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roleCode: z.nativeEnum(RoleCode).default(RoleCode.EMPLOYEE),
  location: z.string().trim().max(120).optional(),
});

export const updateEmployeeSchema = z.object({
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  jobTitle: z.string().trim().min(2).max(120).optional(),
  departmentId: z.string().uuid().optional(),
  managerId: z.string().uuid().nullable().optional(),
  employmentStatus: z.enum(['ACTIVE', 'ON_LEAVE', 'ONBOARDING', 'OFFBOARDING', 'TERMINATED']).optional(),
  workTimezone: z.string().trim().min(2).max(64).optional(),
  location: z.string().trim().max(120).nullable().optional(),
});

// Attendance
export const clockEventSchema = z.object({
  eventType: z.enum(['CLOCK_IN', 'CLOCK_OUT']),
  clientEventId: z.string().trim().min(8).max(128),
  eventTime: z.string().datetime().optional(),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  notes: z.string().trim().max(300).optional(),
  source: z.enum(['WEB', 'MOBILE', 'KIOSK', 'API']).default('WEB'),
});

export const attendanceCorrectionSchema = z.object({
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requestedClockIn: z.string().datetime().optional(),
  requestedClockOut: z.string().datetime().optional(),
  reason: z.string().trim().min(5).max(500),
});

export const reviewDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().trim().max(500).optional(),
});

// Leave
export const createLeaveRequestSchema = z.object({
  leaveTypeId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isHalfDay: z.boolean().default(false),
  halfDaySession: z.enum(['FIRST_HALF', 'SECOND_HALF']).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

// Shifts & holidays
export const createShiftSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(32),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  isOvernight: z.boolean().default(false),
  graceMinutes: z.number().int().min(0).max(120).default(15),
  standardMinutes: z.number().int().min(60).max(960).default(480),
  timezone: z.string().trim().default('Asia/Kolkata'),
});

export const createHolidaySchema = z.object({
  calendarId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  isOptional: z.boolean().default(false),
  description: z.string().trim().max(300).optional(),
});

// Payroll
const decimalAmountSchema = z.string().regex(/^\d+(\.\d{1,2})?$/, 'Must be a valid non-negative decimal with up to 2 decimal places');

export const createPayrollPeriodSchema = z.object({
  name: z.string().trim().min(3).max(100),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().length(3).default('INR'),
});

export const executePayrollRunSchema = z.object({
  payrollPeriodId: z.string().uuid(),
  ruleVersionCode: z.string().trim().min(2).max(64).default('EDU-RULE-2026-V1'),
  idempotencyKey: z.string().trim().min(8).max(128),
  notes: z.string().trim().max(500).optional(),
});

export const createPayrollAdjustmentSchema = z.object({
  payrollRunId: z.string().uuid(),
  employeeId: z.string().uuid(),
  adjustmentType: z.enum(['BONUS', 'ALLOWANCE', 'DEDUCTION', 'CORRECTION']),
  amount: decimalAmountSchema,
  description: z.string().trim().min(3).max(500),
});

export const updateCompensationSchema = z.object({
  baseSalaryMonthly: decimalAmountSchema,
  currency: z.string().length(3).default('INR'),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  salaryStructureId: z.string().uuid().optional(),
  components: z
    .array(
      z.object({
        componentCode: z.string().trim().min(2).max(40),
        amount: decimalAmountSchema,
      })
    )
    .optional(),
});

// Performance
export const createGoalSchema = z.object({
  cycleId: z.string().uuid(),
  employeeId: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional(),
  targetMetric: z.string().trim().max(120).optional(),
  weightPercent: z.number().int().min(1).max(100).default(25),
});

export const submitReviewSchema = z.object({
  goalId: z.string().uuid().optional(),
  cycleId: z.string().uuid(),
  employeeId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  summary: z.string().trim().min(5).max(2000),
  strengths: z.string().trim().max(1000).optional(),
  improvements: z.string().trim().max(1000).optional(),
});

// AI Assistant & Agent
export const aiChatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(2000),
  language: z.enum(['en', 'hi', 'hinglish']).default('en'),
  stream: z.boolean().default(false),
});

export const aiFeedbackSchema = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(['HELPFUL', 'NOT_HELPFUL', 'CORRECTION']),
  comment: z.string().trim().max(1000).optional(),
});

export const agentLeaveStartSchema = z.object({
  message: z.string().trim().min(3).max(1000),
  leaveTypeCode: z.string().trim().max(32).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isHalfDay: z.boolean().default(false),
  reason: z.string().trim().max(500).optional(),
});

export const agentApprovalDecisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  comment: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const promptVersionUpdateSchema = z.object({
  key: z.string().trim().min(2).max(80),
  version: z.string().trim().min(1).max(32),
  systemPrompt: z.string().trim().min(20).max(8000),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
});

export const featureFlagUpdateSchema = z.object({
  enabled: z.boolean(),
  description: z.string().trim().max(300).optional(),
});
