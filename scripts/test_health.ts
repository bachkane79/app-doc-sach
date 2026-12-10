import assert from "node:assert/strict";
import { once } from "node:events";

// No real database is required. Fail on any attempt to acquire a connection,
// including queries made indirectly by startup or request middleware.
process.env.DATABASE_URL ||= "postgresql://unused:unused@127.0.0.1:1/unused";
const { pool } = await import("../src/db/index.ts");
let databaseAttempts = 0;
const rejectDatabase = () => {
  databaseAttempts++;
  throw new Error("Health checks must not access the database");
};
pool.query = rejectDatabase as typeof pool.query;
pool.connect = rejectDatabase as typeof pool.connect;

const { app, initializeServer } = await import("../server.ts");
await initializeServer();
const server = app.listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  for (let i = 0; i < 3; i++) {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    const health = await response.json();
    assert.equal(health.status, "ok");
    assert.equal(health.database, "not_checked");
    assert.equal(typeof health.aiConfigured, "boolean");
  }
  assert.equal((await fetch(`${base}/api/health`, { method: "HEAD" })).status, 200);
  const privateRoutes = [
    ["GET", "/api/db/users/another-account", 401],
    ["POST", "/api/db/users/lookup", 401],
    ["GET", "/api/db/reading-sessions?uid=another-account", 401],
    ["POST", "/api/db/reading-sessions", 401],
    ["GET", "/api/db/paper-sessions?uid=another-account", 401],
    ["POST", "/api/db/paper-sessions", 401],
    ["GET", "/api/db/reading-journals?uid=another-account", 401],
    ["POST", "/api/db/reading-journals", 401],
    ["DELETE", "/api/db/reading-journals/another-journal", 401],
    ["GET", "/api/db/reading-progress/another-account", 401],
    ["GET", "/api/db/registrations?cccdNumber=123", 401],
    ["GET", "/api/khkt/registrations", 401],
    ["GET", "/api/khkt/reading-sessions", 403],
    ["GET", "/api/khkt/paper-sessions", 401],
    ["POST", "/api/khkt/reading-sessions/clean-recalculate", 403],
    ["PUT", "/api/admin/users/any-user/password", 401],
    ["POST", "/api/admin/users/reset-password", 401],
    ["GET", "/api/admin/settings/afk", 401],
    ["PUT", "/api/admin/settings/afk", 401],
  ] as const;
  for (const [method, path, status] of privateRoutes) {
    assert.equal((await fetch(base + path, { method })).status, status, path);
  }
  assert.equal(databaseAttempts, 0);
  console.log("PASS: health probes and anonymous access rejection work with zero database access.");
} finally {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await pool.end();
}
