import { Worker, Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { prisma } from '@peoplecore/database';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';

const QUEUE_NAME = 'peoplecore-jobs';

async function startWorker() {
  const connection = new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  });

  const queue = new Queue(QUEUE_NAME, { connection });

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const startedAt = Date.now();
      logger.info('Processing BullMQ job', { jobId: job.id, name: job.name });
      try {
        if (job.name === 'outbox-dispatch') {
          const pending = await prisma.outboxEvent.findMany({ where: { status: 'QUEUED' }, take: 20 });
          for (const ev of pending) {
            await prisma.outboxEvent.update({
              where: { id: ev.id },
              data: { status: 'COMPLETED', processedAt: new Date(), attempts: { increment: 1 } },
            });
          }
        } else if (job.name === 'attendance-missing-check') {
          const count = await prisma.attendanceRecord.count({ where: { status: 'MISSING_CLOCK_OUT' } });
          logger.info('Attendance missing-clock-out check completed', { count });
        }

        await prisma.jobExecution.create({
          data: {
            queueName: QUEUE_NAME,
            jobName: job.name,
            jobId: job.id ?? null,
            status: 'COMPLETED',
            attempts: job.attemptsMade + 1,
            durationMs: Date.now() - startedAt,
            payloadJson: (job.data as object) ?? {},
            finishedAt: new Date(),
          },
        });
      } catch (err) {
        await prisma.jobExecution.create({
          data: {
            queueName: QUEUE_NAME,
            jobName: job.name,
            jobId: job.id ?? null,
            status: 'FAILED',
            attempts: job.attemptsMade + 1,
            durationMs: Date.now() - startedAt,
            errorMessage: String(err).slice(0, 480),
            finishedAt: new Date(),
          },
        });
        throw err;
      }
    },
    { connection, concurrency: 4 }
  );

  // Schedule repeatable maintenance job safely
  await queue.add('outbox-dispatch', {}, { repeat: { every: 60_000 }, removeOnComplete: 50, removeOnFail: 50 });
  await queue.add('attendance-missing-check', {}, { repeat: { every: 300_000 }, removeOnComplete: 20, removeOnFail: 20 });

  logger.info('PeopleCore BullMQ worker started', { queue: QUEUE_NAME });

  const shutdown = async () => {
    logger.info('Shutting down worker...');
    await worker.close();
    await queue.close();
    await connection.quit();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

startWorker().catch((err) => {
  logger.error('Worker startup failed', { err: String(err) });
  process.exit(1);
});
