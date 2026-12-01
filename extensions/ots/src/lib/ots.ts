import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Region } from "./regions";

// Public client keys shipped in the open-source OTS CLI (sniptt-official/ots, cmd/root.go). They identify the
// client, not a user, and grant no access to stored secrets, which stay encrypted with a key OTS never receives.
const REGION_ENDPOINTS: Record<Region, { url: string; apiKey: string }> = {
  "us-east-1": {
    url: "https://ots.us-east-1.api.sniptt.com/secrets",
    apiKey: "V3aFLdJneB21Cyd5m6peY7TEMy9H13kH3KQUHGnC",
  },
  "eu-central-1": {
    url: "https://ots.eu-central-1.api.sniptt.com/secrets",
    apiKey: "xLNkEyYKlS4Fu3ieSZtjY34rG9DeQXeY3a3QvGwA",
  },
};

const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const REQUEST_TIMEOUT_MS = 15_000;
const VIEWER_ORIGIN = "https://ots.sniptt.com";

export class OtsError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "OtsError";
    this.status = status;
  }
}

function toPaddedBase64Url(key: Buffer): string {
  const unpadded = key.toString("base64url");
  return unpadded.padEnd(Math.ceil(unpadded.length / 4) * 4, "=");
}

export function encryptSecret(plaintext: string): { payloadBase64: string; keyBase64Url: string } {
  const key = randomBytes(32);
  const nonce = randomBytes(NONCE_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const payload = Buffer.concat([nonce, ciphertext, cipher.getAuthTag()]);
  return { payloadBase64: payload.toString("base64"), keyBase64Url: toPaddedBase64Url(key) };
}

export function decryptPayload(payloadBase64: string, keyBase64Url: string): string {
  const payload = Buffer.from(payloadBase64, "base64");
  const key = Buffer.from(keyBase64Url, "base64url");
  const nonce = payload.subarray(0, NONCE_LENGTH);
  const tag = payload.subarray(payload.length - TAG_LENGTH);
  const ciphertext = payload.subarray(NONCE_LENGTH, payload.length - TAG_LENGTH);
  const decipher = createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export async function createSecret(input: {
  plaintext: string;
  expiresInSeconds: number;
  region: Region;
  clientVersion: string;
  fetchImpl?: typeof fetch;
}): Promise<{ url: string }> {
  const { plaintext, expiresInSeconds, region, clientVersion, fetchImpl = fetch } = input;
  const endpoint = REGION_ENDPOINTS[region];
  const { payloadBase64, keyBase64Url } = encryptSecret(plaintext);

  let response: Response;
  try {
    response = await fetchImpl(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Api-Key": endpoint.apiKey,
        "X-Client-Name": "ots-raycast",
        "X-Client-Version": clientVersion,
      },
      body: JSON.stringify({ encryptedBytes: payloadBase64, expiresIn: expiresInSeconds }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new OtsError("Request timed out after 15 seconds");
    }
    if (error instanceof Error) {
      const code = (error.cause as { code?: unknown } | undefined)?.code;
      throw new OtsError(typeof code === "string" ? `${error.message} (${code})` : error.message);
    }
    throw new OtsError(String(error));
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 200);
    throw new OtsError(`OTS responded with ${response.status}${detail ? `: ${detail}` : ""}`, response.status);
  }

  const viewUrl = response.headers.get("X-View-Url");
  if (!viewUrl) {
    throw new OtsError("OTS response is missing the X-View-Url header", response.status);
  }

  let url: URL;
  try {
    url = new URL(viewUrl);
  } catch {
    throw new OtsError("OTS returned an invalid X-View-Url header", response.status);
  }
  if (url.origin !== VIEWER_ORIGIN) {
    throw new OtsError("OTS returned an unexpected X-View-Url origin", response.status);
  }
  url.searchParams.set("ref", "ots-raycast");
  url.searchParams.set("region", region);
  url.searchParams.set("v", clientVersion);
  url.hash = keyBase64Url;
  return { url: url.toString() };
}
