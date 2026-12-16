import 'dotenv/config';
import dns from 'node:dns';
import mysql, { type Pool, type PoolConnection } from 'mysql2/promise';

dns.setDefaultResultOrder('ipv4first');

let pool: Pool | null = null;

function parseMysqlUrl(databaseUrl: string) {
  const match = /^mysql:\/\/([^:]+):(.+)@([^:/]+)(?::(\d+))?\/([^?#]+)(?:\?(.*))?$/.exec(
    databaseUrl.trim(),
  );
  if (!match) {
    throw new Error('Invalid DATABASE_URL format. Expected mysql://user:password@host:port/database');
  }
  const [, rawUser, rawPassword, host, rawPort, rawDatabase] = match;
  const safeDecode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  return {
    host,
    port: rawPort ? Number(rawPort) : 3306,
    user: safeDecode(rawUser),
    password: safeDecode(rawPassword),
    database: rawDatabase,
  };
}

export function getPool(): Pool {
  if (pool) return pool;
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured in .env');
  }
  const cfg = parseMysqlUrl(databaseUrl);
  pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    decimalNumbers: true,
    timezone: 'Z',
  });
  return pool;
}

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export function parseJsonValue<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
