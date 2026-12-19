import { prisma } from '@peoplecore/database';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';

const app = createApp();

const server = app.listen(env.port, () => {
  logger.info('PeopleCore API listening', { port: env.port, env: env.nodeEnv });
});

async function shutdown(signal: string) {
  logger.info('Shutting down PeopleCore API', { signal });
  server.close(async () => {
    await prisma.$disconnect().catch(() => undefined);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
