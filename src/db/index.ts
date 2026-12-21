import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "@/db/schema";
import { getServerEnv, isDatabaseConfigured } from "@/lib/env";

type DbInstance = PostgresJsDatabase<typeof schema>;

declare global {
  var __orderSystemSqlClient: Sql | undefined;
  var __orderSystemDrizzleDb: DbInstance | undefined;
}

export function getDb(): DbInstance {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "DATABASE_NOT_CONFIGURED: Set DATABASE_URL in .env.local or Vercel Environment Variables.",
    );
  }

  if (globalThis.__orderSystemDrizzleDb) {
    return globalThis.__orderSystemDrizzleDb;
  }

  const env = getServerEnv();

  const sqlClient =
    globalThis.__orderSystemSqlClient ??
    postgres(env.DATABASE_URL, {
      // Mandatory for Supabase Supavisor Transaction Pooler (Port 6543)
      prepare: false,
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
    });

  const db = drizzle(sqlClient, { schema });

  // Reuse the client across warm serverless invocations and dev HMR reloads
  globalThis.__orderSystemSqlClient = sqlClient;
  globalThis.__orderSystemDrizzleDb = db;

  return db;
}

export async function closeDbConnection(): Promise<void> {
  if (globalThis.__orderSystemSqlClient) {
    await globalThis.__orderSystemSqlClient.end({ timeout: 5 });
    globalThis.__orderSystemSqlClient = undefined;
    globalThis.__orderSystemDrizzleDb = undefined;
  }
}
