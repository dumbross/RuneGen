import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_PG_CODES = new Set([
  '08000', // connection_exception
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08004', // sqlserver_rejected_establishment_of_sqlconnection
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (scale-to-zero waking up)
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
]);

const TRANSIENT_MSG_PATTERNS = [
  'connection terminated unexpectedly',
  'connection terminated due to connection timeout',
  'server closed the connection unexpectedly',
  'the database system is starting up',
  'cannot connect now',
  'client has encountered a connection error',
  'socket hang up',
  'econnreset',
  'epipe',
];

/**
 * Inspects an error and its `.cause` chain (e.g., DrizzleQueryError -> pg Error)
 * to determine whether it was caused by a transient Cloud SQL disconnect or
 * scale-to-zero wakeup.
 */
export function isTransientDbError(err: unknown): boolean {
  let current: unknown = err;
  let depth = 0;
  while (current && depth < 6) {
    depth += 1;
    if (typeof current === 'object') {
      const obj = current as {
        code?: unknown;
        message?: unknown;
        cause?: unknown;
      };
      if (typeof obj.code === 'string' && TRANSIENT_PG_CODES.has(obj.code)) {
        return true;
      }
      if (typeof obj.message === 'string') {
        const lower = obj.message.toLowerCase();
        if (TRANSIENT_MSG_PATTERNS.some((p) => lower.includes(p))) {
          return true;
        }
      }
      current = obj.cause;
    } else {
      break;
    }
  }
  return false;
}

/**
 * Executes a database operation with automatic retry and backoff when Cloud SQL
 * drops an idle pooled connection or is waking from scale-to-zero.
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  options?: { attempts?: number; baseDelayMs?: number }
): Promise<T> {
  const attempts = Math.max(1, options?.attempts ?? 3);
  const baseDelayMs = Math.max(50, options?.baseDelayMs ?? 300);

  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt >= attempts || !isTransientDbError(err)) {
        throw err;
      }
      const delayMs = baseDelayMs * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 20_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL Developer edition scales to zero and closes idle TCP sockets;
      // pg-pool automatically evicts the dead client and reconnects on next query.
      if (isTransientDbError(err)) {
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
