import type { TinkererApiClient } from "./client";
import { isJsonObject, unwrapPayload } from "../lib/json";
import { parsePromptDisplay } from "../lib/prompt";

export async function fetchPromptDetail(client: TinkererApiClient, id: string, signal?: AbortSignal) {
  const result = await client.call({ path: "prompt.byId", type: "query" }, { id }, signal);
  const payload = unwrapPayload(result);
  return parsePromptDisplay(
    isJsonObject(payload) && isJsonObject(payload.prompt) ? payload.prompt : payload,
    0,
    client.baseUrl,
  );
}
