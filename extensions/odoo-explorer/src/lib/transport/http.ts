import { asOdooError, OdooError } from "../errors";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface HttpResponse {
  status: number;
  ok: boolean;
  text: string;
  json: unknown;
  location?: string;
  url?: string;
}

export function createAbortError(): Error {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

function describeRedirectTarget(location?: string): string {
  if (!location) {
    return "";
  }
  try {
    const parsed = new URL(location);
    return ` to ${parsed.origin}${parsed.pathname}`;
  } catch {
    return "";
  }
}

function redirectError(status: number, location: string | undefined): OdooError {
  return new OdooError(
    "redirect",
    `Odoo responded with a redirect (HTTP ${status})${describeRedirectTarget(location)}. Automatic redirects are disabled to protect your credentials. Update the Odoo URL in your profile to the final base URL (for example https://your-odoo-host or the correct path prefix) and try again.`,
    { status },
  );
}

export async function fetchJson(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<HttpResponse> {
  const { signal, timeoutMs = 15000 } = options;
  if (signal?.aborted) {
    throw createAbortError();
  }

  const expectedOrigin = new URL(url).origin;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetchImpl(url, { ...init, redirect: "manual", signal: controller.signal });
    const location = response.headers?.get?.("location") ?? undefined;
    const responseUrl = response.url;

    if (responseUrl) {
      try {
        if (new URL(responseUrl).origin !== expectedOrigin) {
          throw redirectError(response.status, responseUrl);
        }
      } catch (error) {
        if (error instanceof OdooError) {
          throw error;
        }
      }
    }

    if (response.status >= 300 && response.status < 400) {
      throw redirectError(response.status, location);
    }

    const text = await response.text();
    let json: unknown;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
    }
    return { status: response.status, ok: response.ok, text, json, location, url: responseUrl };
  } catch (error) {
    if (signal?.aborted) {
      throw createAbortError();
    }
    if (controller.signal.aborted) {
      throw new OdooError("timeout", "Request timed out", { cause: error });
    }
    throw asOdooError(error);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}
