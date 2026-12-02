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
  assert.equal(databaseAttempts, 0);
  console.log("PASS: cold start and repeated GET/HEAD health probes work with zero database access.");
} finally {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await pool.end();
}
