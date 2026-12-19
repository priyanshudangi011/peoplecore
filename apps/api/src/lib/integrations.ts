import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { prisma } from '@peoplecore/database';
import { env } from '../config/env.js';

export interface MockEmailPayload {
  organizationId: string;
  to: string;
  subject: string;
  bodyPreview: string;
  idempotencyKey: string;
}

export async function sendMockEmail(payload: MockEmailPayload) {
  return prisma.integrationEvent.upsert({
    where: {
      organizationId_provider_idempotencyKey: {
        organizationId: payload.organizationId,
        provider: 'EMAIL_MOCK',
        idempotencyKey: payload.idempotencyKey,
      },
    },
    update: {},
    create: {
      organizationId: payload.organizationId,
      provider: 'EMAIL_MOCK',
      eventType: 'EMAIL_SENT_SIMULATED',
      idempotencyKey: payload.idempotencyKey,
      status: 'SIMULATED_DELIVERED',
      payloadJson: { to: payload.to, subject: payload.subject, bodyPreview: payload.bodyPreview },
      responseJson: { messageId: `mock-msg-${crypto.randomUUID()}`, simulated: true },
    },
  });
}

export async function syncMockCalendarEvent(
  organizationId: string,
  title: string,
  startDate: string,
  endDate: string,
  idempotencyKey: string
) {
  return prisma.integrationEvent.upsert({
    where: {
      organizationId_provider_idempotencyKey: {
        organizationId,
        provider: 'CALENDAR_MOCK',
        idempotencyKey,
      },
    },
    update: {},
    create: {
      organizationId,
      provider: 'CALENDAR_MOCK',
      eventType: 'CALENDAR_EVENT_SIMULATED',
      idempotencyKey,
      status: 'SIMULATED_SYNCED',
      payloadJson: { title, startDate, endDate },
      responseJson: { externalEventId: `mock-cal-${crypto.randomUUID()}`, simulated: true },
    },
  });
}

export async function persistMockBankExportFile(batchRef: string, content: string): Promise<{ filePath: string; checksumSha256: string }> {
  const dir = path.resolve(env.storageDir, 'mock-bank-exports');
  await fs.mkdir(dir, { recursive: true });
  const safeName = batchRef.replace(/[^A-Za-z0-9_-]/g, '_');
  const filePath = path.join(dir, `${safeName}.csv`);
  await fs.writeFile(filePath, content, 'utf-8');
  const checksumSha256 = crypto.createHash('sha256').update(content).digest('hex');
  return { filePath, checksumSha256 };
}

export async function persistDocumentBytes(storageKey: string, data: Buffer): Promise<{ fullPath: string; checksumSha256: string }> {
  const dir = path.resolve(env.storageDir, 'documents');
  await fs.mkdir(dir, { recursive: true });
  const safeKey = path.basename(storageKey);
  const fullPath = path.join(dir, safeKey);
  await fs.writeFile(fullPath, data);
  const checksumSha256 = crypto.createHash('sha256').update(data).digest('hex');
  return { fullPath, checksumSha256 };
}
