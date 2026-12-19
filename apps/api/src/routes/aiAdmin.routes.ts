import { Router } from 'express';
import { prisma } from '@peoplecore/database';
import {
  PermissionCode,
  agentApprovalDecisionSchema,
  agentLeaveStartSchema,
  aiChatSchema,
  aiFeedbackSchema,
  canAccessAllSalaries,
  featureFlagUpdateSchema,
  promptVersionUpdateSchema,
} from '@peoplecore/shared';
import { AppError } from '../lib/errors.js';
import { metricsState } from '../lib/metrics.js';
import {
  callAgentLeavePlanner,
  callAiChat,
  callAnalyticsSummary,
} from '../lib/pythonClients.js';
import { requireAuth, requirePermission, sendSuccess, writeAuditLog } from '../middleware/auth.js';
import { computeRequestedDays, createLeaveRequestTx } from '../services/leave.service.js';

export const aiAdminRouter = Router();
aiAdminRouter.use(requireAuth);

// --- Workforce Analytics ---
aiAdminRouter.get('/analytics/workforce', async (req, res, next) => {
  try {
    const orgId = req.user!.orgId;
    const allowPayroll = canAccessAllSalaries(req.user!.permissions);

    const [totalEmployees, activeEmployees, terminated, depts, attAgg, leaveAgg, latestRun] =
      await Promise.all([
        prisma.employee.count({ where: { organizationId: orgId } }),
        prisma.employee.count({ where: { organizationId: orgId, employmentStatus: 'ACTIVE' } }),
        prisma.employee.count({ where: { organizationId: orgId, employmentStatus: 'TERMINATED' } }),
        prisma.department.findMany({ where: { organizationId: orgId }, include: { _count: { select: { employees: true } } } }),
        prisma.attendanceRecord.aggregate({
          where: { organizationId: orgId },
          _count: { _all: true },
          _sum: { overtimeMinutes: true },
        }),
        prisma.leaveRequest.aggregate({
          where: { organizationId: orgId, status: 'APPROVED' },
          _sum: { totalDays: true },
        }),
        allowPayroll
          ? prisma.payrollRun.findFirst({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' } })
          : Promise.resolve(null),
      ]);

    const presentCount = await prisma.attendanceRecord.count({ where: { organizationId: orgId, status: 'PRESENT' } });
    const deptCounts = Object.fromEntries(depts.map((d) => [d.name, d._count.employees]));

    const pySummary = await callAnalyticsSummary({
      organization_id: orgId,
      period_label: 'December 2026',
      total_employees: totalEmployees,
      active_employees: activeEmployees,
      terminated_in_period: terminated,
      hired_in_period: 6,
      attendance_present_count: presentCount,
      attendance_expected_count: attAgg._count._all,
      overtime_minutes_total: attAgg._sum.overtimeMinutes ?? 0,
      leave_days_taken: Number(leaveAgg._sum.totalDays ?? 0),
      department_counts: deptCounts,
      caller_role: req.user!.role,
      payroll_total_net: allowPayroll && latestRun ? latestRun.totalNet.toFixed(2) : null,
    });

    if (pySummary) return sendSuccess(res, pySummary);

    // Graceful deterministic fallback if Python analytics service unreachable
    const expected = attAgg._count._all;
    const attRate = expected > 0 ? Number(((presentCount / expected) * 100).toFixed(2)) : 0;
    return sendSuccess(res, {
      organization_id: orgId,
      period_label: 'December 2026',
      metrics: {
        total_employees: totalEmployees,
        active_employees: activeEmployees,
        hired_in_period: 6,
        terminated_in_period: terminated,
        attendance_rate_pct: attRate,
        absenteeism_rate_pct: expected > 0 ? Number((100 - attRate).toFixed(2)) : 0,
        attrition_rate_pct: totalEmployees > 0 ? Number(((terminated / totalEmployees) * 100).toFixed(2)) : 0,
        overtime_hours: Number(((attAgg._sum.overtimeMinutes ?? 0) / 60).toFixed(2)),
        leave_days_taken: Number(leaveAgg._sum.totalDays ?? 0),
        department_distribution: deptCounts,
        authorized_payroll_total_net: allowPayroll && latestRun ? latestRun.totalNet.toFixed(2) : null,
      },
      assumptions: {
        note: 'No automated hiring, promotion, disciplinary, or termination decisions are produced.',
      },
    });
  } catch (err) {
    next(err);
  }
});

// --- AI HR Assistant ---
async function checkAiEnabled(organizationId: string) {
  const [killFlag, enabledFlag] = await Promise.all([
    prisma.featureFlag.findFirst({ where: { organizationId, key: 'ai_kill_switch' } }),
    prisma.featureFlag.findFirst({ where: { organizationId, key: 'ai_assistant_enabled' } }),
  ]);
  if (killFlag?.enabled) {
    throw new AppError(503, 'AI_DISABLED', 'AI assistant is currently disabled by administrator kill switch.');
  }
  if (enabledFlag && !enabledFlag.enabled) {
    throw new AppError(503, 'AI_DISABLED', 'AI assistant is currently disabled.');
  }
}

aiAdminRouter.get('/ai/conversations', async (req, res, next) => {
  try {
    const convs = await prisma.aIConversation.findMany({
      where: { organizationId: req.user!.orgId, userId: req.user!.sub },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 50 } },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    return sendSuccess(res, convs);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.post('/ai/chat', async (req, res, next) => {
  try {
    await checkAiEnabled(req.user!.orgId);
    const body = aiChatSchema.parse(req.body);
    const orgId = req.user!.orgId;
    const role = req.user!.role;

    const activePrompt = await prisma.promptVersion.findFirst({
      where: { key: 'hr_assistant_system', isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    // Authorized knowledge chunks ONLY (filtered by org, role, and non-revoked)
    const docs = await prisma.knowledgeDocument.findMany({
      where: { organizationId: orgId, isRevoked: false, allowedRoles: { has: role } },
      include: { chunks: { include: { embeddings: true } } },
    });
    const chunkPayload = docs.flatMap((d) =>
      d.chunks.map((c) => ({
        chunk_id: c.id,
        document_id: d.id,
        document_title: d.title,
        category: d.category,
        organization_id: d.organizationId,
        allowed_roles: c.allowedRoles,
        is_revoked: d.isRevoked,
        content: c.content,
        embedding: (c.embeddings[0]?.vectorJson as number[] | undefined) ?? undefined,
      }))
    );

    // Build personal context summary ONLY for authenticated user's own data
    const contextSummary: Record<string, unknown> = {};
    if (req.user!.employeeId) {
      const [balances, latestSlip, attPresent, attAbsent, attOt] = await Promise.all([
        prisma.leaveBalance.findMany({
          where: { organizationId: orgId, employeeId: req.user!.employeeId, year: 2026 },
          include: { leaveType: true },
        }),
        prisma.payslip.findFirst({
          where: { organizationId: orgId, employeeId: req.user!.employeeId },
          orderBy: { issuedAt: 'desc' },
        }),
        prisma.attendanceRecord.count({ where: { organizationId: orgId, employeeId: req.user!.employeeId, status: 'PRESENT' } }),
        prisma.attendanceRecord.count({ where: { organizationId: orgId, employeeId: req.user!.employeeId, status: 'ABSENT' } }),
        prisma.attendanceRecord.aggregate({
          where: { organizationId: orgId, employeeId: req.user!.employeeId },
          _sum: { overtimeMinutes: true },
        }),
      ]);
      contextSummary.leaveBalances = balances.map((b) => ({
        code: b.leaveType.code,
        name: b.leaveType.name,
        remainingDays: Number(b.remainingDays),
        pendingDays: Number(b.pendingDays),
      }));
      if (latestSlip) {
        contextSummary.latestPayslip = {
          payslipNumber: latestSlip.payslipNumber,
          periodLabel: latestSlip.periodLabel,
          grossPay: latestSlip.grossPay.toFixed(2),
          deductionsTotal: latestSlip.deductionsTotal.toFixed(2),
          netPay: latestSlip.netPay.toFixed(2),
          currency: latestSlip.currency,
        };
      }
      contextSummary.attendanceSummary = {
        presentDays: attPresent,
        absentDays: attAbsent,
        overtimeHours: Number(((attOt._sum.overtimeMinutes ?? 0) / 60).toFixed(1)),
      };
    }

    const aiResp = await callAiChat({
      organization_id: orgId,
      user_role: role,
      user_name: req.user!.fullName,
      message: body.message,
      language: body.language,
      system_prompt: activePrompt?.systemPrompt ?? '',
      prompt_key: activePrompt?.key ?? 'hr_assistant_system',
      prompt_version: activePrompt?.version ?? '1.0.0',
      context_summary: contextSummary,
      chunks: chunkPayload,
    });

    metricsState.aiRequestsTotal += 1;
    if (aiResp.fallback_used) metricsState.aiFallbacksTotal += 1;
    if (aiResp.refused) metricsState.aiRefusalsTotal += 1;

    // Persist conversation & messages
    const conversation = body.conversationId
      ? await prisma.aIConversation.findFirst({ where: { id: body.conversationId, userId: req.user!.sub, organizationId: orgId } })
      : null;
    const conv =
      conversation ??
      (await prisma.aIConversation.create({
        data: {
          organizationId: orgId,
          userId: req.user!.sub,
          title: body.message.slice(0, 60),
          language: body.language,
        },
      }));

    await prisma.aIMessage.create({
      data: { conversationId: conv.id, role: 'user', content: body.message },
    });

    const assistantMsg = await prisma.aIMessage.create({
      data: {
        conversationId: conv.id,
        role: 'assistant',
        content: String(aiResp.reply ?? ''),
        citationsJson: (aiResp.citations as object) ?? [],
        metadataJson: {
          refused: Boolean(aiResp.refused),
          refusalReason: aiResp.refusal_reason ? String(aiResp.refusal_reason) : null,
        },
        requestMetadata: {
          create: {
            provider: String(aiResp.provider ?? 'mock'),
            model: String(aiResp.model ?? 'mock'),
            promptKey: String(aiResp.prompt_key ?? 'hr_assistant_system'),
            promptVersion: String(aiResp.prompt_version ?? '1.0.0'),
            promptTokens: Number(aiResp.prompt_tokens ?? 0),
            completionTokens: Number(aiResp.completion_tokens ?? 0),
            latencyMs: Number(aiResp.latency_ms ?? 0),
            fallbackUsed: Boolean(aiResp.fallback_used),
          },
        },
      },
    });

    return sendSuccess(res, {
      conversationId: conv.id,
      messageId: assistantMsg.id,
      reply: aiResp.reply,
      citations: aiResp.citations ?? [],
      provider: aiResp.provider,
      model: aiResp.model,
      promptVersion: aiResp.prompt_version,
      refused: Boolean(aiResp.refused),
      fallbackUsed: Boolean(aiResp.fallback_used),
      latencyMs: Number(aiResp.latency_ms ?? 0),
    });
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.post('/ai/feedback', async (req, res, next) => {
  try {
    const body = aiFeedbackSchema.parse(req.body);
    const created = await prisma.aIFeedback.create({
      data: { messageId: body.messageId, userId: req.user!.sub, rating: body.rating, comment: body.comment },
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

// --- Stateful Bounded Leave Workflow Agent (with PostgreSQL checkpoints & human approval gate) ---
aiAdminRouter.get('/agent/runs', async (req, res, next) => {
  try {
    const runs = await prisma.agentRun.findMany({
      where: { organizationId: req.user!.orgId, userId: req.user!.sub },
      include: { checkpoints: { orderBy: { stepIndex: 'asc' } }, approvals: true, toolExecutions: true },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return sendSuccess(res, runs);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.post('/agent/leave/start', async (req, res, next) => {
  try {
    await checkAiEnabled(req.user!.orgId);
    if (!req.user!.employeeId) throw new AppError(400, 'VALIDATION_ERROR', 'Employee profile required for leave agent');
    const body = agentLeaveStartSchema.parse(req.body);
    const orgId = req.user!.orgId;

    const leaveCode = (body.leaveTypeCode ?? 'CL').toUpperCase();
    const leaveType = await prisma.leaveType.findFirst({ where: { organizationId: orgId, code: leaveCode } });
    if (!leaveType) throw new AppError(404, 'NOT_FOUND', `Leave type ${leaveCode} not found`);

    const startDate = body.startDate ?? '2026-12-30';
    const endDate = body.endDate ?? startDate;
    const requestedDays = computeRequestedDays(startDate, endDate, body.isHalfDay);

    const balance = await prisma.leaveBalance.findFirst({
      where: { organizationId: orgId, employeeId: req.user!.employeeId, leaveTypeId: leaveType.id, year: 2026 },
    });
    const availableDays = Number(balance?.remainingDays ?? 0);

    const overlap = await prisma.leaveRequest.findFirst({
      where: {
        organizationId: orgId,
        employeeId: req.user!.employeeId,
        status: { in: ['PENDING', 'APPROVED'] },
        AND: [{ startDate: { lte: new Date(endDate) } }, { endDate: { gte: new Date(startDate) } }],
      },
    });

    let plan: Record<string, unknown>;
    try {
      plan = await callAgentLeavePlanner({
        user_id: req.user!.sub,
        organization_id: orgId,
        user_role: req.user!.role,
        message: body.message,
        leave_type_code: leaveCode,
        start_date: startDate,
        end_date: endDate,
        requested_days: requestedDays,
        available_days: availableDays,
        has_overlap: Boolean(overlap),
        is_half_day: body.isHalfDay,
        reason: body.reason ?? body.message,
      });
    } catch {
      // Deterministic local state machine fallback
      const valid = !overlap && (leaveCode === 'LOP' || availableDays >= requestedDays);
      plan = {
        status: valid ? 'AWAITING_APPROVAL' : 'ESCALATED',
        current_state: valid ? 'AWAITING_HUMAN_APPROVAL' : 'ESCALATED',
        requires_human_approval: valid,
        checkpoints: [
          { step_index: 0, state_name: 'INIT', detail: 'Initialized leave agent' },
          { step_index: 1, state_name: 'CHECK_BALANCE', detail: `${leaveCode}: ${availableDays} available vs ${requestedDays} requested` },
          { step_index: 2, state_name: valid ? 'AWAITING_HUMAN_APPROVAL' : 'ESCALATED', detail: valid ? 'Draft ready for explicit human approval' : 'Policy/balance/overlap escalation' },
        ],
        proposed_tool: valid ? 'submit_approved_leave_request' : null,
        draft: valid ? { leaveTypeId: leaveType.id, leaveTypeCode: leaveCode, startDate, endDate, requestedDays, isHalfDay: body.isHalfDay, reason: body.reason ?? body.message } : null,
        escalation_reason: valid ? null : overlap ? 'Overlapping leave request exists.' : 'Insufficient leave balance.',
      };
    }

    const statusVal = plan.status === 'AWAITING_APPROVAL' ? 'AWAITING_APPROVAL' : 'FAILED';
    const agentRun = await prisma.agentRun.create({
      data: {
        organizationId: orgId,
        userId: req.user!.sub,
        workflowName: 'leave_request_assistant',
        status: statusVal,
        currentState: String(plan.current_state ?? 'ESCALATED'),
        iterationCount: Array.isArray(plan.checkpoints) ? plan.checkpoints.length : 1,
        inputJson: { message: body.message, leaveCode, startDate, endDate, requestedDays },
        draftJson: plan.draft ? { ...(plan.draft as object), leaveTypeId: leaveType.id } : undefined,
        resultJson: plan as object,
        errorMessage: plan.escalation_reason ? String(plan.escalation_reason) : null,
      },
    });

    const cps = (plan.checkpoints as Array<{ step_index: number; state_name: string; detail: string }>) ?? [];
    for (const cp of cps) {
      await prisma.agentCheckpoint.create({
        data: {
          agentRunId: agentRun.id,
          stepIndex: cp.step_index,
          stateName: cp.state_name,
          stateJson: { detail: cp.detail },
        },
      });
    }

    let approval = null;
    if (plan.status === 'AWAITING_APPROVAL') {
      approval = await prisma.agentApproval.create({
        data: {
          agentRunId: agentRun.id,
          toolName: 'submit_approved_leave_request',
          proposalJson: { ...(plan.draft as object), leaveTypeId: leaveType.id },
          status: 'PENDING',
        },
      });
    }

    return sendSuccess(res, { agentRun, approval, plan }, 201);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.post('/agent/approvals/:id/decide', async (req, res, next) => {
  try {
    const body = agentApprovalDecisionSchema.parse(req.body);
    const approval = await prisma.agentApproval.findFirst({
      where: { id: req.params.id },
      include: { agentRun: true },
    });
    if (!approval || approval.agentRun.organizationId !== req.user!.orgId) {
      throw new AppError(404, 'NOT_FOUND', 'Agent approval not found');
    }
    if (approval.agentRun.userId !== req.user!.sub) {
      throw new AppError(403, 'FORBIDDEN', 'Only the owning user can confirm their drafted agent request');
    }
    if (approval.status !== 'PENDING') {
      throw new AppError(409, 'CONFLICT', `Approval already ${approval.status}`);
    }

    if (body.decision === 'REJECTED') {
      await prisma.agentApproval.update({
        where: { id: approval.id },
        data: { status: 'REJECTED', decidedById: req.user!.sub, comment: body.comment, decidedAt: new Date() },
      });
      await prisma.agentRun.update({
        where: { id: approval.agentRunId },
        data: { status: 'REJECTED', currentState: 'REJECTED' },
      });
      return sendSuccess(res, { status: 'REJECTED' });
    }

    const prop = approval.proposalJson as {
      leaveTypeId: string;
      startDate: string;
      endDate: string;
      isHalfDay?: boolean;
      reason?: string;
    };
    const idempKey = body.idempotencyKey ?? `agent-approval-${approval.id}`;

    // Revalidate authorization & balance inside transaction via createLeaveRequestTx!
    const leaveReq = await createLeaveRequestTx({
      organizationId: req.user!.orgId,
      employeeId: req.user!.employeeId!,
      actorUserId: req.user!.sub,
      leaveTypeId: prop.leaveTypeId,
      startDate: prop.startDate,
      endDate: prop.endDate,
      isHalfDay: Boolean(prop.isHalfDay),
      reason: prop.reason ?? 'Submitted via PeopleCore leave workflow agent',
      idempotencyKey: idempKey,
      source: 'AGENT',
    });

    await prisma.toolExecution.upsert({
      where: { toolName_idempotencyKey: { toolName: approval.toolName, idempotencyKey: idempKey } },
      update: {},
      create: {
        agentRunId: approval.agentRunId,
        toolName: approval.toolName,
        isWriteTool: true,
        idempotencyKey: idempKey,
        inputJson: prop as object,
        outputJson: { leaveRequestId: leaveReq.id },
        status: 'SUCCEEDED',
      },
    });
    metricsState.toolExecutionsTotal += 1;

    await prisma.agentApproval.update({
      where: { id: approval.id },
      data: { status: 'APPROVED', decidedById: req.user!.sub, comment: body.comment, decidedAt: new Date() },
    });
    await prisma.agentRun.update({
      where: { id: approval.agentRunId },
      data: { status: 'COMPLETED', currentState: 'SUBMITTED', resultJson: { leaveRequestId: leaveReq.id } },
    });

    return sendSuccess(res, { status: 'COMPLETED', leaveRequest: leaveReq });
  } catch (err) {
    next(err);
  }
});

// --- Administrator Endpoints ---
aiAdminRouter.get('/admin/audit-logs', requirePermission(PermissionCode.ADMIN_AUDIT_READ), async (req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return sendSuccess(res, logs);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/jobs', requirePermission(PermissionCode.ADMIN_JOB_MONITOR), async (req, res, next) => {
  try {
    const jobs = await prisma.jobExecution.findMany({ orderBy: { startedAt: 'desc' }, take: 50 });
    return sendSuccess(res, jobs);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/integrations', requirePermission(PermissionCode.ADMIN_INTEGRATION_MANAGE), async (req, res, next) => {
  try {
    const events = await prisma.integrationEvent.findMany({
      where: { organizationId: req.user!.orgId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return sendSuccess(res, events);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/feature-flags', requirePermission(PermissionCode.ADMIN_FEATURE_FLAG_MANAGE, PermissionCode.ADMIN_AI_CONFIG), async (req, res, next) => {
  try {
    const flags = await prisma.featureFlag.findMany({ where: { organizationId: req.user!.orgId }, orderBy: { key: 'asc' } });
    return sendSuccess(res, flags);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.put('/admin/feature-flags/:key', requirePermission(PermissionCode.ADMIN_FEATURE_FLAG_MANAGE), async (req, res, next) => {
  try {
    const body = featureFlagUpdateSchema.parse(req.body);
    const flagKey = String(req.params.key);
    const updated = await prisma.featureFlag.upsert({
      where: { organizationId_key: { organizationId: req.user!.orgId, key: flagKey } },
      update: { enabled: body.enabled, description: body.description, updatedById: req.user!.sub },
      create: { organizationId: req.user!.orgId, key: flagKey, enabled: body.enabled, description: body.description, updatedById: req.user!.sub },
    });
    await writeAuditLog({
      organizationId: req.user!.orgId,
      actorUserId: req.user!.sub,
      actorRole: req.user!.role,
      action: 'FEATURE_FLAG_UPDATED',
      resourceType: 'FeatureFlag',
      resourceId: updated.key,
      correlationId: req.correlationId,
      metadata: { enabled: body.enabled },
    });
    return sendSuccess(res, updated);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/prompts', requirePermission(PermissionCode.ADMIN_PROMPT_MANAGE), async (_req, res, next) => {
  try {
    const prompts = await prisma.promptVersion.findMany({ orderBy: [{ key: 'asc' }, { createdAt: 'desc' }] });
    return sendSuccess(res, prompts);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.post('/admin/prompts', requirePermission(PermissionCode.ADMIN_PROMPT_MANAGE), async (req, res, next) => {
  try {
    const body = promptVersionUpdateSchema.parse(req.body);
    const created = await prisma.$transaction(async (tx) => {
      if (body.isActive) {
        await tx.promptVersion.updateMany({ where: { key: body.key }, data: { isActive: false } });
      }
      return tx.promptVersion.upsert({
        where: { key_version: { key: body.key, version: body.version } },
        update: { systemPrompt: body.systemPrompt, description: body.description, isActive: body.isActive },
        create: { key: body.key, version: body.version, systemPrompt: body.systemPrompt, description: body.description, isActive: body.isActive, createdById: req.user!.sub },
      });
    });
    return sendSuccess(res, created, 201);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/knowledge', requirePermission(PermissionCode.HR_POLICY_DOC_MANAGE, PermissionCode.ADMIN_AI_CONFIG), async (req, res, next) => {
  try {
    const docs = await prisma.knowledgeDocument.findMany({
      where: { organizationId: req.user!.orgId },
      include: { _count: { select: { chunks: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return sendSuccess(res, docs);
  } catch (err) {
    next(err);
  }
});

aiAdminRouter.get('/admin/users', requirePermission(PermissionCode.ADMIN_USER_MANAGE), async (req, res, next) => {
  try {
    const memberships = await prisma.organizationMembership.findMany({
      where: { organizationId: req.user!.orgId },
      include: {
        user: { select: { id: true, email: true, fullName: true, isActive: true, lastLoginAt: true, isDemoAccount: true } },
        role: { select: { code: true, name: true } },
      },
    });
    return sendSuccess(res, memberships);
  } catch (err) {
    next(err);
  }
});
