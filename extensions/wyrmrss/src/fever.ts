import { createHash } from "node:crypto";

export type ArticleView = "unread" | "saved";
export type ArticleStatus = "read" | "unread" | "saved" | "unsaved";

export interface Article {
  id: number;
  feed_id: number;
  title: string;
  html: string;
  url: string;
  is_read: number;
  is_saved: number;
  created_on_time: number;
}

interface FeverResponse {
  auth: number;
  feeds?: { id: number; title: string }[];
  items?: Article[];
  unread_item_ids?: string;
  saved_item_ids?: string;
}

export function createFeverClient({
  baseUrl,
  username,
  feverPassword,
}: Preferences) {
  const endpoint = new URL(baseUrl.trim());
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
    endpoint.hostname,
  );
  if (
    (endpoint.protocol !== "https:" &&
      !(endpoint.protocol === "http:" && loopback)) ||
    endpoint.username ||
    endpoint.password
  ) {
    throw new Error(
      "Enter an HTTPS WyrmRSS base URL without credentials. HTTP is allowed only on loopback.",
    );
  }
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, "") + "/api/fever/";
  endpoint.search = "";
  endpoint.hash = "";

  const key = createHash("md5")
    .update(`${username.trim()}:${feverPassword}`)
    .digest("hex");

  async function request(
    query: Record<string, string>,
    fields: Record<string, string> = {},
  ) {
    const url = new URL(endpoint);
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      method: "POST",
      body: new URLSearchParams({ api_key: key, ...fields }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 404)
      throw new Error(
        "Fever endpoint unavailable. Check the URL and WyrmRSS version.",
      );
    if (!response.ok)
      throw new Error(
        `WyrmRSS returned HTTP ${response.status}. Check that Fever is enabled.`,
      );
    const data = (await response.json()) as FeverResponse;
    if (data.auth !== 1)
      throw new Error(
        "Fever sign-in failed. Check your username and Fever password.",
      );
    return data;
  }

  return {
    async feeds() {
      const result = await request({ feeds: "" });
      return result.feeds ?? [];
    },

    async list(view: ArticleView) {
      const field = view === "unread" ? "unread_item_ids" : "saved_item_ids";
      const result = await request({ feeds: "", [field]: "" });
      const ids = (result[field] ?? "")
        .split(",")
        .map(Number)
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .sort((a, b) => b - a);
      return {
        ids,
        feeds: new Map(result.feeds?.map((feed) => [feed.id, feed.title])),
      };
    },

    async articles(ids: number[]) {
      if (!ids.length) return [];
      const result = await request({ items: "", with_ids: ids.join(",") });
      return (result.items ?? []).sort(
        (a, b) => b.created_on_time - a.created_on_time || b.id - a.id,
      );
    },

    async mark(id: number, status: ArticleStatus) {
      await request({}, { mark: "item", as: status, id: String(id) });
    },
  };
}

export type FeverClient = ReturnType<typeof createFeverClient>;
