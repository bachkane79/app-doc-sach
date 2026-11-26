import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pool } from "../src/db/index.ts";

const base = process.env.READPLUS_TEST_URL || "http://localhost:3000";
const email = `readplus-smoke-${randomUUID()}@example.invalid`;
let uid = "";

async function request(path: string, body?: unknown, token?: string) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, data: await response.json() };
}

try {
  const registered = await request("/api/auth/register", { name: "Readplus Smoke Test", email, password: randomUUID() });
  assert.equal(registered.status, 201);
  uid = registered.data.user.id;
  const token = registered.data.token;
  assert.equal((await request("/api/auth/me", undefined, token)).status, 200);
  assert.equal((await request("/api/health")).data.database, "connected");
  assert.equal((await request("/api/books/uploaded")).status, 200);
  assert.equal((await request("/api/books/search?q=")).status, 400);
  const session = await request("/api/db/reading-sessions", {
    id: `${uid}-smoke`, uid, dateIso: "2026-11-27", minutes: 3, pagesRead: 2,
  }, token);
  assert.equal(session.status, 200);
  assert.equal((await request("/api/auth/register", { name: "Duplicate", email, password: randomUUID() })).status, 409);
  console.log("PASS: production registration/auth, Neon health, specific book routes, SQL session write, duplicate account rejection.");
} finally {
  await pool.query(`update app_documents set payload=(select coalesce(jsonb_agg(u),'[]'::jsonb)
    from jsonb_array_elements(payload) u where u->>'email' <> $1) where key='auth_users'`, [email]);
  if (uid) await pool.query("delete from reading_sessions where uid=$1", [uid]);
  await pool.end();
}
