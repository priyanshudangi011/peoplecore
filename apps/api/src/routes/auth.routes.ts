import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { prisma } from '@peoplecore/database';
import { loginSchema } from '@peoplecore/shared';
import { env } from '../config/env.js';
import { generateOpaqueToken, sha256, signAccessToken } from '../lib/crypto.js';
import { AppError } from '../lib/errors.js';
import { requireAuth, sendSuccess, writeAuditLog } from '../middleware/auth.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Please try again later.' } },
});

function setAuthCookies(res: import('express').Response, accessToken: string, refreshToken: string) {
  const base = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.isProd,
    path: '/',
  };
  res.cookie('pc_access_token', accessToken, { ...base, maxAge: 15 * 60 * 1000 });
  res.cookie('pc_refresh_token', refreshToken, {
    ...base,
    maxAge: env.refreshTokenTtlDays * 24 * 60 * 60 * 1000,
  });
}

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
      include: {
        memberships: {
          where: { isActive: true },
          include: {
            organization: true,
            role: { include: { permissions: { include: { permission: true } } } },
          },
        },
        employeeLinks: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new AppError(403, 'FORBIDDEN', 'Account is temporarily locked due to repeated failed attempts');
    }

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      const attempts = user.failedLoginAttempts + 1;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: attempts,
          lockedUntil: attempts >= 6 ? new Date(Date.now() + 15 * 60 * 1000) : null,
        },
      });
      await writeAuditLog({
        actorUserId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        correlationId: req.correlationId,
        ipAddress: req.ip,
        outcome: 'FAILURE',
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
    }

    const membership = input.organizationSlug
      ? user.memberships.find((m) => m.organization.slug === input.organizationSlug)
      : user.memberships[0];

    if (!membership) {
      throw new AppError(403, 'TENANT_ISOLATION_VIOLATION', 'User does not belong to the requested organization');
    }

    const permissions = membership.role.permissions.map((rp) => rp.permission.code);
    const emp = user.employeeLinks.find((e) => e.organizationId === membership.organizationId) ?? null;

    if (emp && emp.employmentStatus === 'TERMINATED') {
      throw new AppError(403, 'FORBIDDEN', 'Account disabled after offboarding');
    }

    const family = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
    const rawRefresh = generateOpaqueToken();

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        organizationId: membership.organizationId,
        tokenFamily: family,
        userAgent: req.header('User-Agent')?.slice(0, 290),
        ipAddress: req.ip?.slice(0, 60),
        expiresAt,
      },
    });

    await prisma.refreshToken.create({
      data: {
        sessionId: session.id,
        userId: user.id,
        tokenHash: sha256(rawRefresh),
        family,
        expiresAt,
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const accessToken = signAccessToken({
      sub: user.id,
      orgId: membership.organizationId,
      role: membership.role.code,
      permissions,
      employeeId: emp?.id ?? null,
      sessionId: session.id,
      email: user.email,
      fullName: user.fullName,
    });

    setAuthCookies(res, accessToken, rawRefresh);

    await writeAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      actorRole: membership.role.code,
      action: 'AUTH_LOGIN_SUCCESS',
      resourceType: 'Session',
      resourceId: session.id,
      correlationId: req.correlationId,
      ipAddress: req.ip,
    });

    return sendSuccess(res, {
      accessToken,
      refreshToken: rawRefresh,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: membership.role.code,
        roleName: membership.role.name,
        permissions,
        employeeId: emp?.id ?? null,
        employeeCode: emp?.employeeCode ?? null,
        organization: {
          id: membership.organization.id,
          name: membership.organization.name,
          slug: membership.organization.slug,
          currency: membership.organization.defaultCurrency,
          timezone: membership.organization.defaultTimezone,
        },
        isDemoAccount: user.isDemoAccount,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const rawToken = (req.body?.refreshToken as string | undefined) ?? (req.cookies?.pc_refresh_token as string | undefined);
    if (!rawToken) throw new AppError(401, 'UNAUTHORIZED', 'Refresh token required');

    const tokenHash = sha256(rawToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: true },
    });

    if (!existing) throw new AppError(401, 'UNAUTHORIZED', 'Invalid refresh token');

    // Reuse detection: if token was already revoked, revoke entire family & session!
    if (existing.revokedAt || existing.session.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { family: existing.family, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await prisma.session.updateMany({
        where: { tokenFamily: existing.family, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'REFRESH_TOKEN_REUSE_DETECTED' },
      });
      await writeAuditLog({
        organizationId: existing.session.organizationId,
        actorUserId: existing.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        resourceType: 'Session',
        resourceId: existing.sessionId,
        correlationId: req.correlationId,
        ipAddress: req.ip,
        outcome: 'SECURITY_REVOKED',
      });
      throw new AppError(401, 'UNAUTHORIZED', 'Refresh token reuse detected. Session family revoked.');
    }

    if (existing.expiresAt < new Date()) {
      throw new AppError(401, 'UNAUTHORIZED', 'Refresh token expired');
    }

    const membership = await prisma.organizationMembership.findFirst({
      where: { userId: existing.userId, organizationId: existing.session.organizationId, isActive: true },
      include: {
        user: { include: { employeeLinks: true } },
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (!membership || !membership.user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'User membership no longer active');
    }

    const newRaw = generateOpaqueToken();
    const newExp = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
    const created = await prisma.$transaction(async (tx) => {
      const nextTok = await tx.refreshToken.create({
        data: {
          sessionId: existing.sessionId,
          userId: existing.userId,
          tokenHash: sha256(newRaw),
          family: existing.family,
          expiresAt: newExp,
        },
      });
      await tx.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), replacedBy: nextTok.id },
      });
      return nextTok;
    });

    const emp = membership.user.employeeLinks.find((e) => e.organizationId === membership.organizationId) ?? null;
    const accessToken = signAccessToken({
      sub: membership.userId,
      orgId: membership.organizationId,
      role: membership.role.code,
      permissions: membership.role.permissions.map((rp) => rp.permission.code),
      employeeId: emp?.id ?? null,
      sessionId: existing.sessionId,
      email: membership.user.email,
      fullName: membership.user.fullName,
    });

    setAuthCookies(res, accessToken, newRaw);
    return sendSuccess(res, { accessToken, refreshToken: newRaw, rotatedId: created.id });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await prisma.session.update({
      where: { id: req.user!.sessionId },
      data: { revokedAt: new Date(), revokeReason: 'USER_LOGOUT' },
    });
    await prisma.refreshToken.updateMany({
      where: { sessionId: req.user!.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    res.clearCookie('pc_access_token', { path: '/' });
    res.clearCookie('pc_refresh_token', { path: '/' });
    return sendSuccess(res, { loggedOut: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const org = await prisma.organization.findUnique({ where: { id: req.user!.orgId } });
    const emp = req.user!.employeeId
      ? await prisma.employee.findUnique({
          where: { id: req.user!.employeeId },
          include: { department: true },
        })
      : null;
    return sendSuccess(res, {
      id: req.user!.sub,
      email: req.user!.email,
      fullName: req.user!.fullName,
      role: req.user!.role,
      permissions: req.user!.permissions,
      employee: emp,
      organization: org,
    });
  } catch (err) {
    next(err);
  }
});
