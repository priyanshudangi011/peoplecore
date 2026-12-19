export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'TENANT_ISOLATION_VIOLATION'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INSUFFICIENT_LEAVE_BALANCE'
  | 'PAYROLL_IMMUTABLE'
  | 'PAYROLL_APPROVAL_SEPARATION'
  | 'RATE_LIMITED'
  | 'AI_DISABLED'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: {
    page?: number;
    limit?: number;
    total?: number;
    totalPages?: number;
    correlationId?: string;
    [key: string]: unknown;
  };
  correlationId?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
  correlationId?: string;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

export const DEMO_NOTICE =
  'Synthetic educational HR & payroll dataset. Educational payroll rules only — not statutory tax or labor-law advice.';

export const PAYROLL_STATUS_FLOW = [
  'DRAFT',
  'CALCULATED',
  'REVIEWED',
  'APPROVED',
  'FINALIZED',
] as const;

export type PayrollRunStatus = (typeof PAYROLL_STATUS_FLOW)[number];
