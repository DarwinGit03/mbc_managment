import { createSign } from "node:crypto";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const GOOGLE_SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";

export class GoogleSheetsError extends Error {
  constructor(public readonly status: number) {
    super("Google Sheets request failed.");
  }
}

function encodeBase64Url(value: string | Buffer) {
  return Buffer.from(value).toString("base64url");
}

function createServiceAssertion(serviceAccount: string, privateKey: string, issuedAt: number) {
  const header = encodeBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = encodeBase64Url(
    JSON.stringify({
      iss: serviceAccount,
      scope: GOOGLE_SHEETS_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  return `${unsigned}.${signer.sign(privateKey).toString("base64url")}`;
}

async function getGoogleAccessToken(serviceAccount: string, privateKey: string) {
  let issuedAt = Math.floor(Date.now() / 1000);
  try {
    const timeResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: "HEAD",
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const googleTime = Date.parse(timeResponse.headers.get("date") ?? "");
    if (Number.isFinite(googleTime)) issuedAt = Math.floor(googleTime / 1000);
  } catch {
    // Fall back to the local clock when the OAuth server time cannot be read.
  }
  const assertion = createServiceAssertion(serviceAccount, privateKey, issuedAt);
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!response.ok) throw new GoogleSheetsError(response.status);
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new GoogleSheetsError(502);
  return data.access_token;
}

export async function readGoogleSheetValues(spreadsheetId: string, range: string) {
  const serviceAccount = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!serviceAccount || !privateKey) throw new GoogleSheetsError(503);

  const token = await getGoogleAccessToken(serviceAccount, privateKey);
  const url = new URL(
    `${GOOGLE_SHEETS_API}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
  );
  url.searchParams.set("valueRenderOption", "FORMATTED_VALUE");
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!response.ok) throw new GoogleSheetsError(response.status);
  const sheet = (await response.json()) as { values?: unknown[][] };
  return sheet.values ?? [];
}
