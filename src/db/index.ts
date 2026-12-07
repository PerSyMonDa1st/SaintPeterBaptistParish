import { Pool, type PoolClient } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as common from "./schema/common";
import * as baseLookup from "./schema/base-lookup";
import * as auth from "./schema/auth";
import * as sync from "./schema/sync";
import * as docs from "./schema/documents-notifications";
import * as finance from "./schema/finance";
import * as sacraments from "./schema/sacraments";
import * as masses from "./schema/masses";
import * as facilitiesRegistry from "./schema/facilities-registry";
import * as blogs from "./schema/blogs";
import * as priests from "./schema/priests";
import { getEnv } from "@/lib/env";

export const fullSchema = {
  ...common,
  ...baseLookup,
  ...auth,
  ...sync,
  ...docs,
  ...finance,
  ...sacraments,
  ...masses,
  ...facilitiesRegistry,
  ...blogs,
  ...priests,
};

export type AppDb = NodePgDatabase<typeof fullSchema>;
export type DbTx = Parameters<Parameters<AppDb["transaction"]>[0]>[0] | AppDb;

declare global {
  var __spbpPool: Pool | undefined;
}

function attachPoolErrorHandler(pool: Pool): Pool {
  pool.on("error", (err) => {
    if ((err as { code?: string }).code !== "57P01") {
      console.error("[pg-pool] idle client error:", err.message);
    }
  });
  return pool;
}

export function getPool(): Pool {
  if (!globalThis.__spbpPool) {
    const env = getEnv();
    const isServerless = Boolean(process.env.VERCEL);
    const max = env.PG_POOL_MAX ?? (isServerless ? 3 : 15);
    globalThis.__spbpPool = attachPoolErrorHandler(
      new Pool({
        connectionString: env.DATABASE_URL,
        max,
        ...(isServerless ? { idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 } : {}),
      })
    );
  }
  return globalThis.__spbpPool;
}

export function getDb(): AppDb {
  return drizzle(getPool(), { schema: fullSchema });
}

export function createDbFromUrl(connectionString: string): { pool: Pool; db: AppDb } {
  const pool = attachPoolErrorHandler(new Pool({ connectionString, max: 10 }));
  return { pool, db: drizzle(pool, { schema: fullSchema }) };
}

export async function withPgClient<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}
