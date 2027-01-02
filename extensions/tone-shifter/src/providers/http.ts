import { confirmAlert, LocalStorage } from "@raycast/api";
import { MAX_OUTPUT_BYTES, ProviderId, ProviderSettingsError } from "./types";

interface PostJsonOptions {
  timeoutMs: number;
  provider: Extract<ProviderId, "ollama" | "openai-compatible">;
  apiKey?: string;
}

function httpFailure(status: number): Error {
  if (status === 401 || status === 403) {
    return new ProviderSettingsError("Access denied. Check your API key, endpoint and model permissions.");
  }
  if (status === 429) {
    return new ProviderSettingsError("Provider limit reached. Wait before retrying or check your usage limits.");
  }
  if (status >= 500) return new Error(`Provider unavailable (HTTP ${status}). Try again later.`);
  if (status >= 300 && status < 400) {
    return new ProviderSettingsError("Redirects are disabled. Configure the final base URL.");
  }
  return new ProviderSettingsError(`Request rejected (HTTP ${status}). Check the provider URL and model.`);
}

async function approveDestination(url: URL, options: PostJsonOptions): Promise<void> {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const insecure = !local && url.protocol === "http:";
  if (insecure && options.apiKey) {
    throw new Error("Use HTTPS for a remote API key, or connect through a local tunnel.");
  }
  if (local && !options.apiKey) return;

  const key = `approved-destination:${options.provider}`;
  const destination = JSON.stringify([url.href, Boolean(options.apiKey)]);
  if (!insecure && (await LocalStorage.getItem<string>(key)) === destination) return;
  const approved = await confirmAlert({
    title: insecure ? "Send text over unencrypted HTTP?" : "Trust this provider destination?",
    message: [
      url.href,
      options.apiKey ? "This sends text, instructions and your saved API key." : "This sends text and instructions.",
      insecure ? "Others on the network may read or change them." : "Future rewrites to this destination will be automatic.",
    ].join("\n\n"),
    primaryAction: { title: insecure ? "Send Once" : "Trust and Send" },
    dismissAction: { title: "Cancel" },
  });
  if (!approved) throw new Error("Request cancelled. No text or key was sent.");
  if (!insecure) await LocalStorage.setItem(key, destination);
}

async function readLimitedBody(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let byteCount = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    byteCount += value.byteLength;
    if (byteCount > MAX_OUTPUT_BYTES) {
      await reader.cancel();
      throw new Error("Provider response exceeded the 1 MB output limit.");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(byteCount);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function postJson(
  url: string,
  body: unknown,
  options: PostJsonOptions,
): Promise<unknown> {
  const endpoint = new URL(url);
  await approveDestination(endpoint, options);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "manual",
      credentials: "omit",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(options.apiKey ? { Authorization: `Bearer ${options.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      await response.body?.cancel();
      throw httpFailure(response.status);
    }

    const responseText = await readLimitedBody(response);
    try {
      return JSON.parse(responseText) as unknown;
    } catch {
      throw new Error("Provider returned invalid JSON. Check the API base URL.");
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Provider request timed out after ${Math.round(options.timeoutMs / 1_000)} seconds.`);
    }
    if (error instanceof TypeError) throw new Error("Could not reach the provider. Check the URL, server and TLS settings.");
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function normalizeBaseUrl(value: string | undefined, providerName: string): string {
  const normalized = value?.trim();
  if (!normalized) {
    throw new Error(`Set the ${providerName} base URL in the extension preferences.`);
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Set a valid ${providerName} base URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${providerName} base URL must use HTTP or HTTPS.`);
  }
  if (parsed.username || parsed.password || /[?#\\\s]/.test(normalized)) {
    throw new Error(`Use a ${providerName} base URL without credentials, spaces, query parameters or fragments.`);
  }
  return parsed.href.replace(/\/+$/, "");
}
