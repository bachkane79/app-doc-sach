import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

const globalForDb = globalThis as unknown as {
  _postgresPool?: Pool;
  _postgresPoolErrorBound?: boolean;
};

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for the server database connection.");
}

const pool =
  globalForDb._postgresPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    enableChannelBinding: true,
    max: 10,
    connectionTimeoutMillis: 20000,
    idleTimeoutMillis: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });

if (!globalForDb._postgresPoolErrorBound) {
  pool.on("error", (err) => {
    console.warn(
      "[DB Pool] Idle PostgreSQL connection closed (will reconnect automatically):",
      err?.message || err
    );
  });
  globalForDb._postgresPoolErrorBound = true;
}

if (process.env.NODE_ENV !== "production") {
  globalForDb._postgresPool = pool;
}

export const db = drizzle(pool, { schema });
export { pool };
