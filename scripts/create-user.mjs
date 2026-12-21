import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

function readSecret(label) {
  stdout.write(label);
  const wasRaw = stdin.isRaw ?? false;
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    let value = "";
    const onData = (chunk) => {
      for (const character of chunk.toString()) {
        if (character === "\u0003") {
          stdin.removeListener("data", onData);
          stdin.setRawMode(wasRaw);
          stdout.write("\n");
          reject(new Error("User creation cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          stdin.removeListener("data", onData);
          stdin.setRawMode(wasRaw);
          stdin.pause();
          stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else {
          value += character;
        }
      }
    };

    stdin.on("data", onData);
  });
}

const prompt = stdin.isTTY ? createInterface({ input: stdin, output: stdout }) : null;
const pool = mysql.createPool({
  host: process.env.DB_HOST ?? "127.0.0.1",
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? "root",
  password: process.env.DB_PASSWORD ?? "",
  database: process.env.DB_NAME ?? "",
  waitForConnections: true,
  connectionLimit: 1,
});

try {
  let answers;
  if (stdin.isTTY) {
    const email = await prompt.question("User email: ");
    const username = await prompt.question("Username: ");
    const displayName = await prompt.question("Display name: ");
    const role = await prompt.question("Role (admin/leader/member) [admin]: ");
    prompt.close();
    const password = await readSecret("Password (8+ characters): ");
    const confirmation = await readSecret("Confirm password: ");
    answers = [email, username, displayName, role, password, confirmation];
  } else {
    let input = "";
    for await (const chunk of stdin) input += chunk;
    answers = input.trimEnd().split(/\r?\n/);
    if (answers.length !== 6) {
      throw new Error(
        "Non-interactive input must provide email, username, name, role, password, and confirmation on separate lines.",
      );
    }
  }

  const [emailInput, usernameInput, displayNameInput, roleValue, password, confirmation] = answers;
  const email = emailInput.trim().toLowerCase();
  const username = usernameInput.trim().toLowerCase();
  const displayName = displayNameInput.trim();
  const roleInput = roleValue.trim();
  const role = roleInput || "admin";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Enter a valid email address (maximum 254 characters).");
  }
  if (!/^[a-z0-9._-]{3,80}$/.test(username))
    throw new Error(
      "Username must be 3-80 characters using letters, numbers, dots, underscores, or hyphens.",
    );
  if (!displayName || displayName.length > 160) {
    throw new Error("Display name is required (maximum 160 characters).");
  }
  if (!["admin", "leader", "member"].includes(role)) {
    throw new Error("Role must be admin, leader, or member.");
  }
  if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Password must be at least 8 characters and at most 72 UTF-8 bytes.");
  }
  if (password !== confirmation) throw new Error("Passwords do not match.");

  const passwordHash = await bcrypt.hash(password, 8);
  const [accessRoleColumn] = await pool.execute(
    `SELECT COUNT(*) AS available FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'access_role_id'`,
  );
  if (accessRoleColumn[0].available) {
    const [roleRows] = await pool.execute(
      "SELECT id FROM access_roles WHERE system_key = ? AND is_active = 1 LIMIT 1",
      [role],
    );
    if (!roleRows[0]) {
      throw new Error("Create the system role catalog before creating users.");
    }
    await pool.execute(
      `INSERT INTO users (email, username, display_name, password_hash, role, access_role_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [email, username, displayName, passwordHash, role, roleRows[0].id],
    );
  } else {
    await pool.execute(
      "INSERT INTO users (email, username, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?)",
      [email, username, displayName, passwordHash, role],
    );
  }
  stdout.write(
    `Created ${role} user ${email} (${username}). The password is stored as a bcrypt hash.\n`,
  );
} catch (error) {
  stdout.write(`${error instanceof Error ? error.message : "Could not create user."}\n`);
  process.exitCode = 1;
} finally {
  prompt?.close();
  await pool.end();
}
