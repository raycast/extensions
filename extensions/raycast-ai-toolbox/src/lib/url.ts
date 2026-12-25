// Base URL normalization + endpoint construction.
// Derived from Pocket AI (MIT), simplified and made DeepSeek-friendly.

const DEFAULT_BASE_URL = "https://api.deepseek.com/v1";

/**
 * Normalize an OpenAI-compatible base URL.
 * - Empty input falls back to the DeepSeek default.
 * - Rejects non-http(s) protocols, embedded credentials, query and fragment.
 * - Strips trailing slashes and an accidental trailing `/chat/completions`.
 *
 * The result never ends with `/`, so callers can safely append a path.
 */
export function normalizeBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim() || DEFAULT_BASE_URL;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Base URL 必须是一个合法的 http/https 地址。");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Base URL 必须使用 http:// 或 https:// 协议。");
  }
  if (url.username || url.password) {
    throw new Error(
      "Base URL 不要内嵌用户名或密码，API Key 请在密码配置项中填写。",
    );
  }
  if (url.search || url.hash) {
    throw new Error("Base URL 不要包含查询参数或片段（#）。");
  }
  url.pathname = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "");
  return url.toString().replace(/\/$/, "");
}

/** Full chat/completions endpoint for a given base URL. */
export function completionUrl(base: string | undefined): string {
  return `${normalizeBaseUrl(base)}/chat/completions`;
}

/** Models list endpoint for a given base URL. */
export function modelsUrl(base: string | undefined): string {
  return `${normalizeBaseUrl(base)}/models`;
}
