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

  return mysql.createPool({
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD ?? "",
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
