import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/db/index.ts";

try {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Database migrations completed.");
} catch {
  console.error("Database migration failed. Check server database access and configuration.");
  process.exitCode = 1;
} finally {
  await pool.end();
}
