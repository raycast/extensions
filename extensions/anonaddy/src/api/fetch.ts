import { getPreferenceValues } from "@raycast/api";
import AddyError, { parseErrorMessage } from "./error";

type Init = { body?: Record<string, unknown> | null | undefined } & Omit<RequestInit, "body">;

async function fetch<R = void>(path: string, init: Init = {}): Promise<R> {
  const { apiKey, endpoint } = getPreferenceValues<ExtensionPreferences>();
  const base = endpoint ?? "https://app.addy.io/";
  const baseUrl = new URL("api/v1/", base.endsWith("/") ? base : `${base}/`);
  const url = new URL(path, baseUrl);

  const response = await global.fetch(url.toString(), {
    ...init,
    body: JSON.stringify(init.body),
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
  });

  if (!response.ok) {
    // Keep whatever explanation the server sent (e.g. validation errors) instead of a bare status code
    const body = await response.json().catch(() => undefined);

    throw new AddyError(response.status, parseErrorMessage(body) ?? `API Error: ${response.status}`);
  }

  try {
    return (await response.json()) as R;
  } catch {
    return undefined as R;
  }
}

export default fetch;
