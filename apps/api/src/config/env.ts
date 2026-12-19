import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function requiredInProd(name: string, devFallback: string): string {
  const val = process.env[name];
  if (val && val.trim().length > 0) return val.trim();
  if (isProd) {
    throw new Error(`Missing required production environment variable: ${name}`);
  }
  return devFallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd,
  port: Number(process.env.PORT ?? process.env.API_PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://peoplecore:peoplecore_dev@localhost:5432/peoplecore',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  jwtAccessSecret: requiredInProd('JWT_ACCESS_SECRET', 'dev-access-secret-peoplecore-change-in-prod-32chars'),
  jwtRefreshSecret: requiredInProd('JWT_REFRESH_SECRET', 'dev-refresh-secret-peoplecore-change-in-prod-32chars'),
  accessTokenTtl: process.env.JWT_ACCESS_TTL ?? '15m',
  refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  payrollServiceUrl: process.env.PAYROLL_SERVICE_URL ?? 'http://127.0.0.1:8001',
  analyticsServiceUrl: process.env.ANALYTICS_SERVICE_URL ?? 'http://127.0.0.1:8002',
  internalServiceToken: requiredInProd('INTERNAL_SERVICE_TOKEN', 'dev-internal-service-token-change-in-prod'),
  storageDir: process.env.STORAGE_DIR ?? './storage',
  enableEmbeddedWorker: process.env.ENABLE_EMBEDDED_WORKER === 'true',
};
