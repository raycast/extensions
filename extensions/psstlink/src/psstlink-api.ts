import { encryptSecretForUpload, generateLinkKey } from "./crypto/client-crypto";

export const DEFAULT_BASE_URL = "https://psstlink.com";

export type ExpirationOption = "30m" | "1h" | "4h" | "1d" | "3d" | "7d";

export type CreateSecretLinkOptions = {
  secret: string;
  expiration?: ExpirationOption;
  passphrase?: string;
};

export class PsstlinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PsstlinkError";
  }
}

export function buildShareUrl(baseUrl: string, secretId: string, linkKey: string): string {
  const origin = baseUrl.replace(/\/$/, "");
  return `${origin}/s/${secretId}#${linkKey}`;
}

type CreateSlipResponse = {
  id: string;
  expiresAt: number;
};

type ErrorBody = {
  message?: string;
  statusMessage?: string;
};

const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);
const MAX_ATTEMPTS = 4;

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function postCreateSlip(baseUrl: string, body: Record<string, unknown>): Promise<CreateSlipResponse> {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/api/secrets`;
  let lastError = "Request failed.";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (response.ok) {
      return (await response.json()) as CreateSlipResponse;
    }

    let detail = response.statusText;
    try {
      const errorBody = (await response.json()) as ErrorBody;
      detail = errorBody.message || errorBody.statusMessage || detail;
    } catch {
      try {
        detail = await response.text();
      } catch {
        // keep statusText
      }
    }

    lastError = `API request failed (${response.status}): ${detail}`;

    if (!RETRYABLE_STATUS.has(response.status) || attempt === MAX_ATTEMPTS) {
      throw new PsstlinkError(lastError);
    }

    await sleep(250 * 2 ** (attempt - 1));
  }

  throw new PsstlinkError(lastError);
}

export async function createSecretLink(
  options: CreateSecretLinkOptions,
  baseUrl = DEFAULT_BASE_URL,
): Promise<{ link: string; expiresAt: number }> {
  const secret = options.secret;
  if (secret.length === 0) {
    throw new PsstlinkError("Secret cannot be empty.");
  }

  const linkKey = generateLinkKey();
  const encrypted = await encryptSecretForUpload(secret, linkKey, options.passphrase);

  const { id, expiresAt } = await postCreateSlip(baseUrl, {
    ciphertext: encrypted.ciphertext,
    clientIv: encrypted.clientIv,
    kdfSalt: encrypted.kdfSalt,
    passphraseVerifier: encrypted.passphraseVerifier,
    expiration: options.expiration ?? "1h",
  });

  return {
    link: buildShareUrl(baseUrl, id, linkKey),
    expiresAt,
  };
}
