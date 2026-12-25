import { SignInError } from "./sign-in-error";
const DEFAULT_API_URL = "https://api.toneclone.ai";

// Validate the user-supplied API URL preference and return it as a base URL.
export function normalizeBaseUrl(rawPreference: string | undefined): string {
  const rawUrl = rawPreference?.trim() || DEFAULT_API_URL;
  try {
    const url = new URL(rawUrl);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))
    ) {
      throw new SignInError("API URL must use HTTP or HTTPS protocol");
    }
    // Endpoints are appended as "/path"; a trailing slash would produce "//path".
    return (url.origin + url.pathname).replace(/\/+$/, "");
  } catch {
    throw new SignInError(
      "Invalid API URL format. Use HTTPS, or HTTP on localhost, without credentials, query parameters or fragments.",
    );
  }
}
