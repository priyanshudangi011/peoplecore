import { PrismaClient } from '@prisma/client';

declare global {
  // eslint-disable-next-line no-var
  var __peoplecorePrisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__peoplecorePrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__peoplecorePrisma = prisma;
}

export { PrismaClient, Prisma } from '@prisma/client';
export type * from '@prisma/client';
