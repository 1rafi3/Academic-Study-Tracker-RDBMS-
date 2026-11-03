import { PrismaClient } from '@prisma/client';

export type DBConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';

const getDatabaseUrl = (): string | undefined => {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }
  return process.env.DATABASE_URL;
};

const globalForPrisma = globalThis as unknown as {
  prismaInstance?: PrismaClient;
};

const resolvedUrl = getDatabaseUrl();

export const prisma: PrismaClient =
  globalForPrisma.prismaInstance ??
  new PrismaClient(
    resolvedUrl
      ? {
          datasources: {
            db: {
              url: resolvedUrl,
            },
          },
        }
      : undefined
  );

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prismaInstance = prisma;
}

let connectionStatus: DBConnectionStatus = 'disconnected';
let connectionError: string | null = null;
let connectedDatabaseName: string | null = null;
let connectedHost: string | null = null;

function parseConnectionMeta(url?: string): { host: string | null; database: string | null } {
  if (!url) return { host: null, database: null };
  try {
    const parsed = new URL(url);
    return {
      host: parsed.hostname + (parsed.port ? `:${parsed.port}` : ''),
      database: parsed.pathname.replace(/^\//, '') || null,
    };
  } catch {
    return { host: null, database: null };
  }
}

export const connectDB = async (): Promise<void> => {
  const url = getDatabaseUrl();

  if (!url) {
    connectionStatus = 'disconnected';
    connectionError = 'DATABASE_URL environment variable is not defined.';
    console.warn('⚠️ [Database] DATABASE_URL not found in environment. Running without active MySQL connection.');
    return;
  }

  const meta = parseConnectionMeta(url);
  connectedHost = meta.host;
  connectedDatabaseName = meta.database;

  try {
    connectionStatus = 'connecting';
    console.log('🔄 [Database] Attempting connection to MySQL / MariaDB (Prisma ORM)...');

    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;

    connectionStatus = 'connected';
    connectionError = null;
    console.log(`✅ [Database] MySQL RDBMS Connected: ${connectedHost}/${connectedDatabaseName}`);
  } catch (err: unknown) {
    connectionStatus = 'error';
    const message = err instanceof Error ? err.message : String(err);
    connectionError = message;
    console.error(`❌ [Database] MySQL Connection Error: ${message}`);
    console.warn('💡 [Database] Ensure XAMPP MySQL/MariaDB is running and academic_tracker_db exists.');
  }
};

export const disconnectDB = async (): Promise<void> => {
  try {
    await prisma.$disconnect();
    connectionStatus = 'disconnected';
  } catch {
    // ignore disconnect errors during teardown
  }
};

export const getDBStatus = () => {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    status: connectionStatus,
    engine: 'MySQL / MariaDB (InnoDB + Prisma ORM)',
    error: isProd ? (connectionError ? 'Database connection error' : null) : connectionError,
    host: isProd ? null : connectedHost,
    database: isProd ? null : connectedDatabaseName,
  };
};
