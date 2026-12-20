import { Cache } from "@raycast/api";
import { HLTB_BASE_URL, HLTB_API_SEARCH_INIT_ENDPOINT, HLTB_USER_AGENT, TOKEN_CACHE_DURATION_MS } from "./constants";
import type { TokenCache } from "./types";

interface FetchConfig {
  timeout?: number;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

const cache = new Cache();

export class ApiService {
  private static getDefaultHeaders(): Record<string, string> {
    return {
      "content-type": "application/json",
      origin: HLTB_BASE_URL,
      referer: HLTB_BASE_URL,
      "User-Agent": HLTB_USER_AGENT,
    };
  }

  private static async readJson<T>(response: Response): Promise<T> {
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("HowLongToBeat returned an unexpected response. Please try again later.");
    }
    return response.json() as Promise<T>;
  }

  public static async getAuthToken(query: string): Promise<TokenCache> {
    const cachedToken = cache.get("hltb_auth_token");
    if (cachedToken) {
      const parsed = JSON.parse(cachedToken) as TokenCache;
      if (
        Date.now() - parsed.timestamp < TOKEN_CACHE_DURATION_MS &&
        parsed.value &&
        parsed.userAgent === HLTB_USER_AGENT
      ) {
        return parsed;
      }
    }

    const initUrl = new URL(HLTB_API_SEARCH_INIT_ENDPOINT, HLTB_BASE_URL);
    initUrl.searchParams.set("t", Date.now().toString());

    const response = await fetch(initUrl.href, {
      headers: {
        ...this.getDefaultHeaders(),
        referer: `${HLTB_BASE_URL}?q=${query}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to get auth token: ${response.statusText}`);
    }

    const data = await this.readJson<{ token: string }>(response);
    if (!data.token) {
      throw new Error("HowLongToBeat did not return a search token.");
    }

    const newToken: TokenCache = {
      value: data.token,
      userAgent: HLTB_USER_AGENT,
      timestamp: Date.now(),
    };

    cache.set("hltb_auth_token", JSON.stringify(newToken));

    return newToken;
  }

  public static async postWithAuth<T>(
    url: string,
    data: unknown,
    query: string,
    config?: FetchConfig,
  ): Promise<{ data: T }> {
    const auth = await this.getAuthToken(query);

    const controller = config?.signal ? null : new AbortController();
    const timeoutId = config?.timeout && controller ? setTimeout(() => controller.abort(), config.timeout) : null;

    const absoluteUrl = new URL(url, HLTB_BASE_URL).href;

    try {
      const response = await fetch(absoluteUrl, {
        method: "POST",
        headers: {
          ...this.getDefaultHeaders(),
          ...config?.headers,
          "x-auth-token": auth.value,
        },
        body: JSON.stringify(data),
        signal: config?.signal || controller?.signal,
      });

      if (timeoutId) clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Request failed: ${response.statusText}`);
      }

      return { data: await this.readJson<T>(response) };
    } catch (error) {
      if (timeoutId) clearTimeout(timeoutId);
      throw error;
    }
  }
}
