import { onStart, onShutdown } from "@netlify/server";
import { app, initializeServer } from "../server.ts";
import { pool } from "../src/db/index.ts";
import { drainBackgroundTasks } from "./runtime/backgroundTasks.ts";
declare const __READPLUS_INDEX_HTML__: string;
if (!process.env.AUTH_TOKEN_SECRET || process.env.AUTH_TOKEN_SECRET.length < 32) throw new Error("AUTH_TOKEN_SECRET must be a stable server secret of at least 32 characters.");
onStart(() => initializeServer({ indexHtml: __READPLUS_INDEX_HTML__ }));
onShutdown(async ({ drained }) => { await drained; await drainBackgroundTasks(); await pool.end(); });
export default app;
