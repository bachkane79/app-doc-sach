import { startServer } from "../server.ts";
startServer().catch(() => { console.error("Server startup failed. Check environment and apply database migrations."); process.exitCode = 1; });
