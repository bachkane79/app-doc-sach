import { AsyncLocalStorage } from "node:async_hooks";
import fs from "node:fs";
import type { PoolClient } from "pg";
import { pool } from "./index.ts";

type Context = { client?: Promise<PoolClient>; keys: Set<string> };
const context = new AsyncLocalStorage<Context>();

/** Hold document locks across a route's read/modify/write sequence. */
export async function withDocumentTransaction<T>(operation: () => Promise<T>): Promise<T> {
  if (context.getStore()) return operation();
  const state: Context = { keys: new Set() };
  return context.run(state, async () => {
    try {
      const result = await operation();
      if (state.client) await (await state.client).query("COMMIT");
      return result;
    } catch (error) {
      if (state.client) await (await state.client).query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      if (state.client) (await state.client).release();
    }
  });
}

async function clientForKey(key: string): Promise<PoolClient> {
  const state = context.getStore()!;
  state.client ??= pool.connect().then(async (client) => {
    try { await client.query("BEGIN"); return client; }
    catch (error) { client.release(); throw error; }
  });
  const client = await state.client;
  if (!state.keys.has(key)) {
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`readplus:document:${key}`]);
    state.keys.add(key);
  }
  return client;
}

/** Read local JSON only when seeding a missing PostgreSQL document. */
export async function readDocument<T>(key: string, fallback: T, legacyPath?: string): Promise<T> {
  return withDocumentTransaction(async () => {
    const client = await clientForKey(key);
    const stored = await client.query("select payload from app_documents where key=$1", [key]);
    if (stored.rows[0]) return stored.rows[0].payload as T;
    let initial = fallback;
    if (process.env.NODE_ENV !== "production" && legacyPath && fs.existsSync(legacyPath)) {
      try { initial = JSON.parse(fs.readFileSync(legacyPath, "utf8")) as T; } catch {}
    }
    await client.query("insert into app_documents (key,payload) values ($1,$2::jsonb)", [key, JSON.stringify(initial)]);
    return initial;
  });
}

export async function writeDocument(key: string, payload: unknown): Promise<void> {
  return withDocumentTransaction(async () => {
    const client = await clientForKey(key);
    await client.query(`insert into app_documents (key,payload) values ($1,$2::jsonb)
      on conflict(key) do update set payload=excluded.payload, updated_at=now()`, [key, JSON.stringify(payload)]);
  });
}
