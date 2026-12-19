import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { prisma } from '@peoplecore/database';
import { hasPermission, type PermissionCode } from '@peoplecore/shared';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { metricsState } from '../lib/metrics.js';

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
      correlationId?: string;
    }
  }
}

export function correlationMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('X-Correlation-Id');
  const cid = incoming && incoming.length <= 128 ? incoming : crypto.randomUUID();
  req.correlationId = cid;
  res.setHeader('X-Correlation-Id', cid);
  metricsState.httpRequestsTotal += 1;
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.header('Authorization');
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : (req.cookies?.pc_access_token as string | undefined);

    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const decoded = verifyAccessToken(token);
    // Verify session has not been revoked (e.g., after logout or offboarding termination)
    const session = await prisma.session.findUnique({
      where: { id: decoded.sessionId },
      select: { revokedAt: true, expiresAt: true },
    });
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Session expired or revoked');
    }

    req.user = decoded;
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired access token'));
  }
}

export function requirePermission(...required: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    const ok = required.some((perm) => hasPermission(req.user!.permissions, perm));
    if (!ok) {
      return next(new AppError(403, 'FORBIDDEN', `Missing required permission: ${required.join(' or ')}`));
    }
    next();
  };
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200, meta?: Record<string, unknown>) {
  return res.status(statusCode).json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
    correlationId: res.getHeader('X-Correlation-Id'),
  });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const correlationId = req.correlationId ?? 'unknown';
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      correlationId,
    });
  }

  // Zod validation error compatibility
  if (err && typeof err === 'object' && 'issues' in err && Array.isArray((err as { issues: unknown[] }).issues)) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload',
        details: (err as { issues: unknown[] }).issues,
      },
      correlationId,
    });
  }

  metricsState.httpErrorsTotal += 1;
  logger.error('Unhandled API error', { correlationId, err: String(err) });
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected server error occurred',
    },
    correlationId,
  });
}

export async function writeAuditLog(params: {
  organizationId?: string | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  correlationId?: string | null;
  ipAddress?: string | null;
  outcome?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId ?? null,
        actorUserId: params.actorUserId ?? null,
        actorRole: params.actorRole ?? null,
        action: params.action,
        resourceType: params.resourceType,
        resourceId: params.resourceId ?? null,
        correlationId: params.correlationId ?? null,
        ipAddress: params.ipAddress ?? null,
        outcome: params.outcome ?? 'SUCCESS',
        metadataJson: params.metadata ? (params.metadata as object) : undefined,
      },
    });
  } catch (err) {
    logger.warn('Failed to write audit log', { action: params.action, err: String(err) });
  }
}
