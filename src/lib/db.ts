import mysql, { type Pool } from "mysql2/promise";

declare global {
  // Reuse the pool through Next.js development hot reloads.
  var chmsPool: Pool | undefined;
}

function createPool(): Pool {
  const database = process.env.DB_NAME;
  if (!database) {
    throw new Error("DB_NAME is required to connect to the ChMS database.");
  }

  const user = process.env.DB_USER ?? (process.env.NODE_ENV === "production" ? "" : "root");
  const password = process.env.DB_PASSWORD ?? "";
  const port = Number(process.env.DB_PORT ?? 3306);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("DB_PORT must be a valid TCP port number.");
  }

  const isProductionBuild = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isProductionBuild) {
    if (!user || !password) {
      throw new Error("DB_USER and DB_PASSWORD must be configured in production.");
    }
    if (user.toLowerCase() === "root") {
      throw new Error("Use a dedicated least-privilege database account in production.");
    }
  }

  return mysql.createPool({
    host: process.env.DB_HOST ?? "127.0.0.1",
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    enableKeepAlive: true,
  });
}

export const db = globalThis.chmsPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalThis.chmsPool = db;
}
