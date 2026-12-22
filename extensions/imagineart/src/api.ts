import { getPreferenceValues } from "@raycast/api";

const API_BASE = "https://api.imagine.art/v1";
const POLL_TIMEOUT_MS = 10 * 60 * 1000;

export type MediaKind = "image" | "video";

type GenerationOutput = string | { url?: string };

type Generation = {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  images?: GenerationOutput[];
  videos?: GenerationOutput[];
  error?: string;
};

function getApiKey(): string {
  return getPreferenceValues<Preferences>().apiKey.trim();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestGeneration(
  path: string,
  init: RequestInit = {},
): Promise<Generation> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getApiKey()}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  const body = (await response.json().catch(() => null)) as {
    data?: Generation & { error?: string };
    error?: string;
    message?: string;
  } | null;

  if (!response.ok || !body?.data) {
    const message =
      body?.data?.error ??
      body?.error ??
      body?.message ??
      `${response.status} ${response.statusText}`;
    throw new Error(message);
  }

  return body.data;
}

/**
 * Submits a generation and polls until it finishes. ImagineArt generation
 * is asynchronous: the submit call returns 202 with a pending generation,
 * and the result URL only appears once the status reaches "completed".
 * Output URLs are signed and temporary, so callers should surface them
 * promptly rather than store them.
 */
export async function generate(
  kind: MediaKind,
  model: string,
  input: Record<string, unknown>,
  onStatus?: (status: Generation["status"]) => void,
): Promise<string> {
  let generation = await requestGeneration(`/${kind}/generate`, {
    method: "POST",
    body: JSON.stringify({ model, input }),
  });
  onStatus?.(generation.status);

  const pollIntervalMs = kind === "image" ? 3000 : 5000;
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (
    generation.status === "pending" ||
    generation.status === "processing"
  ) {
    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out waiting for generation ${generation.id}. It may still finish on ImagineArt's side.`,
      );
    }
    await sleep(pollIntervalMs);
    generation = await requestGeneration(
      `/generations/${generation.id}/status`,
    );
    onStatus?.(generation.status);
  }

  if (generation.status !== "completed") {
    throw new Error(
      generation.error ?? `Generation ${generation.id} ${generation.status}`,
    );
  }

  const outputs = kind === "image" ? generation.images : generation.videos;
  const first = outputs?.[0];
  const url = typeof first === "string" ? first : first?.url;
  if (!url) {
    throw new Error(`Generation ${generation.id} completed without a ${kind}`);
  }
  return url;
}
