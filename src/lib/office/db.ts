import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { getEnv } from "@/lib/env";

let pool: Pool | null = null;
let cachedUrl: string | null = null;

export class ParishDbNotConfiguredError extends Error {
  constructor() {
    super("PARISHDB_URL is not configured on this server.");
    this.name = "ParishDbNotConfiguredError";
  }
}

export function getParishDbPool(): Pool {
  const url = getEnv().PARISHDB_URL;
  if (!url) {
    throw new ParishDbNotConfiguredError();
  }
  if (!pool || cachedUrl !== url) {
    pool = mysql.createPool({
      uri: url,
      waitForConnections: true,
      connectionLimit: 8,
      queueLimit: 0,
      dateStrings: true,
      decimalNumbers: true,
    });
    cachedUrl = url;
  }
  return pool;
}

export async function queryRows<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const [rows] = await getParishDbPool().execute<RowDataPacket[]>(
    sql,
    params as Parameters<Pool["execute"]>[1]
  );
  return rows as unknown as T[];
}

export async function execSql(
  sql: string,
  params: unknown[] = []
): Promise<ResultSetHeader> {
  const [result] = await getParishDbPool().execute<ResultSetHeader>(
    sql,
    params as Parameters<Pool["execute"]>[1]
  );
  return result;
}

/**
 * Serializes MyISAM read-modify-write sequences (e.g. MAX(receipt) + 1)
 * using an explicit connection-scoped table lock.
 */
export async function withTableLock<T>(
  lockClause: string,
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  const conn = await getParishDbPool().getConnection();
  try {
    await conn.query(`LOCK TABLES ${lockClause}`);
    return await fn(conn);
  } finally {
    try {
      await conn.query("UNLOCK TABLES");
    } catch {
      // Connection may already be closed
    }
    conn.release();
  }
}

export async function tableExists(tableName: string): Promise<boolean> {
  const rows = await queryRows<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?)",
    [tableName]
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

export async function getTableColumns(tableName: string): Promise<string[]> {
  const rows = await queryRows<{ COLUMN_NAME: string }>(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?)",
    [tableName]
  );
  return rows.map((r) => r.COLUMN_NAME);
}

export function getOfficeErrorStatus(err: unknown): number {
  if (err instanceof ParishDbNotConfiguredError) return 503;
  return 500;
}
