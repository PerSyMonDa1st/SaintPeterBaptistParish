import mysql, { type Pool, type PoolConnection, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { Pool as PgPool } from "pg";
import { getEnv } from "@/lib/env";

let pool: Pool | null = null;
let cachedUrl: string | null = null;

let pgPool: PgPool | null = null;
let cachedPgUrl: string | null = null;

const OFFICE_TABLES = [
  "admin",
  "tblparishsettings",
  "tblcode",
  "tblcodeitems",
  "tblsched",
  "tblbackup",
  "usedreceipt",
  "tblincome",
  "tbltime",
  "usedvoucher",
  "tbldisburse",
  "tblcuria",
  "tbltrialbalance",
  "tblbonorum",
  "baptism",
  "confirmation",
  "marriage",
  "death",
  "cemetery",
  "laybrgy",
  "laybrgyzone",
  "laybrgyhh",
] as const;

const OFFICE_TABLE_SET = new Set<string>(OFFICE_TABLES);

const PG_KEY_MAP: Record<string, string> = {
  parcode: "parCode",
  parname: "parName",
  paradd: "parAdd",
  arstart: "arStart",
  cvstart: "cvStart",
  genfund: "genFund",
  confund: "conFund",
  codename: "codeName",
  codeid: "codeID",
  subcode: "subCode",
  codeitemname: "codeItemName",
  codeitemnameid: "codeItemNameID",
  usedreceiptid: "usedreceiptID",
  usedvoucherid: "usedvoucherID",
  transacseq: "transacSeq",
  tblincomeid: "tblincomeID",
  tbldisburseid: "tbldisburseID",
  fullname: "fullName",
  userid: "userID",
  begingenfund: "beginGenFund",
  beginconsfund: "beginConsFund",
  monyear: "monYear",
  confirmdate: "confirmDate",
  marriagedate: "marriageDate",
  deathdate: "deathDate",
  burialdate: "burialDate",
  groomage: "groomAge",
  groomfather: "groomFather",
  groommother: "groomMother",
  brideage: "brideAge",
  bridefather: "brideFather",
  bridemother: "brideMother",
  namebrgy: "nameBrgy",
  refno: "refNo",
  maxr: "maxR",
  maxv: "maxV",
};

const NUMERIC_KEYS = new Set<string>([
  "amount",
  "amt",
  "total",
  "cnt",
  "arStart",
  "cvStart",
  "genFund",
  "conFund",
  "beginGenFund",
  "beginConsFund",
  "maxR",
  "maxV",
  "quantity",
]);

const OFFICE_READ_ONLY_MESSAGE =
  "Cloud Admin is read-only for CaceresSys office records. Encode new receipts, vouchers, and register entries on the parish office PC — changes sync here automatically every 10 minutes.";

export class ParishDbNotConfiguredError extends Error {
  constructor() {
    super("PARISHDB_URL is not configured on this server.");
    this.name = "ParishDbNotConfiguredError";
  }
}

export class OfficeReadOnlyError extends Error {
  constructor(message = OFFICE_READ_ONLY_MESSAGE) {
    super(message);
    this.name = "OfficeReadOnlyError";
  }
}

export function isOfficeMirrorMode(): boolean {
  return !getEnv().PARISHDB_URL;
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

function getMirrorPgPool(): PgPool {
  const url = getEnv().DATABASE_URL;
  if (!pgPool || cachedPgUrl !== url) {
    pgPool = new PgPool({
      connectionString: url,
      max: 4,
    });
    cachedPgUrl = url;
  }
  return pgPool;
}

export function translateOfficeSqlToPg(sql: string): string {
  // 1. Strip MySQL backticks
  let out = sql.replace(/`([A-Za-z0-9_]+)`/g, "$1");

  // 2. Qualify known office table names after FROM / JOIN (stateless, PgBouncer-safe)
  out = out.replace(
    /\b(FROM|JOIN)\s+(?!office_mirror\.)([A-Za-z_][A-Za-z0-9_]*)\b/gi,
    (match, kw: string, table: string) => {
      const lower = table.toLowerCase();
      if (OFFICE_TABLE_SET.has(lower)) {
        return `${kw} office_mirror.${lower}`;
      }
      return match;
    }
  );

  // 3. MySQL DATE_FORMAT -> Postgres TO_CHAR
  out = out.replace(
    /DATE_FORMAT\s*\(\s*([^,]+?)\s*,\s*'%M %d, %Y - %h:%i %p'\s*\)/gi,
    "TO_CHAR($1, 'FMMonth DD, YYYY - HH12:MI AM')"
  );

  // 4. MySQL GROUP_CONCAT(DISTINCT expr SEPARATOR 'sep') -> Postgres STRING_AGG
  out = out.replace(
    /GROUP_CONCAT\s*\(\s*DISTINCT\s+(.+?)\s+SEPARATOR\s+'([^']*)'\s*\)/gi,
    "STRING_AGG(DISTINCT $1, '$2')"
  );

  // 5. Case-insensitive LIKE (matches MySQL default collation)
  out = out.replace(/\bLIKE\b/gi, "ILIKE");

  // 6. Convert ? placeholders outside single-quoted literals to $1, $2, ...
  let idx = 0;
  let inSingleQuote = false;
  let result = "";
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (ch === "'") {
      if (inSingleQuote && out[i + 1] === "'") {
        result += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      result += ch;
      continue;
    }
    if (ch === "?" && !inSingleQuote) {
      idx += 1;
      result += `$${idx}`;
      continue;
    }
    result += ch;
  }

  return result;
}

export function remapPgRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {};
  for (const [rawKey, rawVal] of Object.entries(row)) {
    const lower = rawKey.toLowerCase();
    const targetKey = PG_KEY_MAP[lower] ?? rawKey;
    const val =
      NUMERIC_KEYS.has(targetKey) && typeof rawVal === "string" && rawVal.trim() !== ""
        ? Number(rawVal)
        : rawVal;
    mapped[targetKey] = val;
  }
  if ("id" in mapped && !("ID" in mapped)) {
    mapped.ID = mapped.id;
  }
  return mapped as T;
}

export async function queryRows<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  if (isOfficeMirrorMode()) {
    const pgSql = translateOfficeSqlToPg(sql);
    const res = await getMirrorPgPool().query(pgSql, params);
    return res.rows.map((r) => remapPgRow<T>(r as Record<string, unknown>));
  }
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
  if (isOfficeMirrorMode()) {
    throw new OfficeReadOnlyError();
  }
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
  if (isOfficeMirrorMode()) {
    throw new OfficeReadOnlyError();
  }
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
  if (isOfficeMirrorMode()) {
    const res = await getMirrorPgPool().query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM information_schema.tables WHERE table_schema = 'office_mirror' AND LOWER(table_name) = LOWER($1)",
      [tableName]
    );
    return Number(res.rows[0]?.cnt ?? 0) > 0;
  }
  const rows = await queryRows<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?)",
    [tableName]
  );
  return Number(rows[0]?.cnt ?? 0) > 0;
}

export async function getTableColumns(tableName: string): Promise<string[]> {
  if (isOfficeMirrorMode()) {
    const res = await getMirrorPgPool().query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'office_mirror' AND LOWER(table_name) = LOWER($1) ORDER BY ordinal_position",
      [tableName]
    );
    return res.rows.map((r) => PG_KEY_MAP[r.column_name.toLowerCase()] ?? r.column_name);
  }
  const rows = await queryRows<{ COLUMN_NAME: string }>(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = LOWER(?)",
    [tableName]
  );
  return rows.map((r) => r.COLUMN_NAME);
}

export interface OfficeMirrorMeta {
  lastSyncedAt: string | null;
  sourceHost: string | null;
  rowCounts: Record<string, number>;
}

export async function getOfficeMirrorMeta(): Promise<OfficeMirrorMeta | null> {
  if (!isOfficeMirrorMode()) return null;
  try {
    const res = await getMirrorPgPool().query<{
      last_synced_at: Date | string | null;
      source_host: string | null;
      row_counts: Record<string, number> | null;
    }>(
      "SELECT last_synced_at, source_host, row_counts FROM office_mirror._mirror_meta WHERE id = 1 LIMIT 1"
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      lastSyncedAt: row.last_synced_at ? new Date(row.last_synced_at).toISOString() : null,
      sourceHost: row.source_host ?? null,
      rowCounts: row.row_counts ?? {},
    };
  } catch {
    return null;
  }
}

export function getOfficeErrorStatus(err: unknown): number {
  if (err instanceof OfficeReadOnlyError) return 403;
  if (err instanceof ParishDbNotConfiguredError) return 503;
  return 500;
}
