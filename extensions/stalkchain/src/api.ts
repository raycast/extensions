import { getPreferenceValues, open } from "@raycast/api";
import { showFailureToast, useFetch } from "@raycast/utils";

export const BASE_URL = "https://data.stalkchain.com";
export const DASHBOARD_URL = "https://data.stalkchain.com/dashboard";

export interface ToolResult<T> {
  data?: T;
  notes?: string[];
  credits: { charged?: number; remaining: number };
  meta: { tool: string; generatedAt: string; durationMs: number };
}

interface RestError {
  error?: { code?: string; message?: string; topup_url?: string; required_credits?: number; balance_credits?: number };
}

export class StalkChainError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly topupUrl?: string,
  ) {
    super(message);
    this.name = "StalkChainError";
  }
}

function headers() {
  const { apiKey } = getPreferenceValues<Preferences>();
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const err = (body as RestError | null)?.error;
    if (response.status === 401) {
      throw new StalkChainError("Your API key is missing, invalid or revoked.", 401, err?.code);
    }
    if (response.status === 402) {
      const need = err?.required_credits ? ` This call needs ${err.required_credits.toLocaleString()} credits.` : "";
      throw new StalkChainError(
        `${err?.message ?? "Not enough credits."}${need}`,
        402,
        err?.code,
        err?.topup_url ?? DASHBOARD_URL,
      );
    }
    throw new StalkChainError(
      err?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      err?.code,
    );
  }
  return body as T;
}

export function showError(error: Error) {
  if (error instanceof StalkChainError && error.status === 401) {
    showFailureToast(error, {
      title: "Invalid StalkChain API key",
      primaryAction: { title: "Open Dashboard", onAction: () => open(DASHBOARD_URL) },
    });
    return;
  }
  if (error instanceof StalkChainError && error.status === 402) {
    showFailureToast(error, {
      title: "Insufficient credits",
      primaryAction: { title: "Add Credits", onAction: () => open(error.topupUrl ?? DASHBOARD_URL) },
    });
    return;
  }
  showFailureToast(error, { title: "StalkChain request failed" });
}

/**
 * Calls one StalkChain tool once. Every call spends credits, so the request only runs when `execute` is true,
 * and callers never derive the body from search text.
 */
export function useTool<T>(tool: string, body: Record<string, unknown>, options: { execute?: boolean } = {}) {
  return useFetch<ToolResult<T>, undefined>(`${BASE_URL}/api/v1/tools/${tool}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    parseResponse,
    execute: options.execute ?? true,
    keepPreviousData: true,
    onError: showError,
  });
}

export function useApi<T>(path: string) {
  return useFetch<T, undefined>(`${BASE_URL}${path}`, {
    headers: headers(),
    parseResponse,
    onError: showError,
  });
}
