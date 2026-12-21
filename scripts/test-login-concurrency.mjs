const baseUrl = (process.env.CHMS_TEST_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const accountsJson = process.env.CHMS_TEST_LOGIN_ACCOUNTS_JSON;
const singleIdentifier = process.env.CHMS_TEST_LOGIN_IDENTIFIER;
const singlePassword = process.env.CHMS_TEST_LOGIN_PASSWORD;
const singleAccountConcurrency = Number(process.env.CHMS_TEST_LOGIN_CONCURRENCY ?? 5);

function fail(message) {
  console.error(`Login security check failed: ${message}`);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function cookieFrom(response) {
  const setCookie = response.headers.getSetCookie?.()[0];
  return setCookie?.split(";", 1)[0] ?? "";
}

async function postLogin(loginIdentifier, loginPassword) {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword }),
  });
}

assert(
  process.env.CHMS_TEST_ALLOW_SESSION_REPLACEMENT === "YES",
  "set CHMS_TEST_ALLOW_SESSION_REPLACEMENT=YES to confirm dedicated test accounts may be signed out.",
);

let accounts;
let repeatedAccount = false;
if (accountsJson) {
  try {
    accounts = JSON.parse(accountsJson);
  } catch {
    fail("CHMS_TEST_LOGIN_ACCOUNTS_JSON must be valid JSON.");
  }
  assert(Array.isArray(accounts), "CHMS_TEST_LOGIN_ACCOUNTS_JSON must be a JSON array.");
  assert(
    accounts.length >= 2 && accounts.length <= 25,
    "provide 2 to 25 dedicated accounts for multi-user load.",
  );
  assert(
    accounts.every(
      (account) =>
        account &&
        typeof account.identifier === "string" &&
        account.identifier.trim() &&
        typeof account.password === "string" &&
        account.password,
    ),
    "each test account must have a non-empty identifier and password.",
  );
  const identifiers = accounts.map((account) => account.identifier.trim().toLowerCase());
  assert(
    new Set(identifiers).size === identifiers.length,
    "multi-user test identifiers must be unique.",
  );
} else {
  assert(
    singleIdentifier && singlePassword,
    "set CHMS_TEST_LOGIN_IDENTIFIER and CHMS_TEST_LOGIN_PASSWORD, or provide CHMS_TEST_LOGIN_ACCOUNTS_JSON.",
  );
  assert(
    Number.isInteger(singleAccountConcurrency) &&
      singleAccountConcurrency >= 2 &&
      singleAccountConcurrency <= 8,
    "single-account concurrency must be an integer from 2 to 8.",
  );
  repeatedAccount = true;
  accounts = Array.from({ length: singleAccountConcurrency }, () => ({
    identifier: singleIdentifier,
    password: singlePassword,
  }));
}

const target = new URL(baseUrl);
const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
assert(
  isLocal || process.env.CHMS_TEST_ALLOW_REMOTE_TARGET === "YES",
  "remote targets require CHMS_TEST_ALLOW_REMOTE_TARGET=YES.",
);

console.log(`Checking ${baseUrl} with ${accounts.length} simultaneous sign-ins.`);
console.log("Use dedicated test accounts; each sign-in replaces that account's prior session.");

const healthResponse = await fetch(`${baseUrl}/api/health`);
assert(healthResponse.ok, `/api/health returned HTTP ${healthResponse.status}.`);

const unauthorizedChecks = await Promise.all([
  fetch(`${baseUrl}/api/auth/me`),
  fetch(`${baseUrl}/api/admin/health`),
]);
assert(
  unauthorizedChecks.every((response) => response.status === 401),
  "unauthenticated access must return 401.",
);

const unknownAccountResponse = await postLogin(
  `security-check-${Date.now()}@invalid.example`,
  "not-a-real-password-2026",
);
const wrongPasswordResponse = await postLogin(
  accounts[0].identifier,
  `security-check-wrong-${Date.now()}`,
);
const [unknownAccountBody, wrongPasswordBody] = await Promise.all([
  unknownAccountResponse.json(),
  wrongPasswordResponse.json(),
]);
assert(unknownAccountResponse.status === 401, "unknown account should return 401.");
assert(wrongPasswordResponse.status === 401, "wrong password should return 401.");
assert(
  unknownAccountBody.error === wrongPasswordBody.error &&
    unknownAccountBody.message === wrongPasswordBody.message,
  "unknown account and wrong password responses must be indistinguishable.",
);

const loginResponses = await Promise.all(
  accounts.map((account) => postLogin(account.identifier, account.password)),
);
const loginStatuses = loginResponses.map((response) => response.status);
assert(
  loginStatuses.every((status) => status === 200),
  `simultaneous sign-ins returned ${loginStatuses.join(", ")}; check rate limits, server logs, and database pool health.`,
);

const loginCookies = loginResponses.map(cookieFrom);
assert(loginCookies.every(Boolean), "successful sign-ins must return session cookies.");
const sessionChecks = await Promise.all(
  loginCookies.map((cookie) => fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } })),
);
if (repeatedAccount) {
  const activeSessions = sessionChecks.filter((response) => response.status === 200).length;
  assert(
    activeSessions === 1,
    `expected exactly one active session after concurrent sign-ins; found ${activeSessions}.`,
  );
} else {
  assert(
    sessionChecks.every((response) => response.status === 200),
    "every dedicated account should retain its own active session after concurrent sign-ins.",
  );
}

const cleanupResponses = await Promise.all(
  loginCookies.map((cookie) =>
    fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Cookie: cookie },
    }),
  ),
);
assert(
  cleanupResponses.every((response) => response.ok),
  "could not clear all test account sessions after the check.",
);

console.log("Passed: unauthenticated routes return 401.");
console.log("Passed: unknown account and wrong password return the same generic error.");
console.log(`Passed: ${accounts.length} simultaneous sign-ins completed successfully.`);
console.log("Passed: expected session rules held and test sessions were cleared.");
