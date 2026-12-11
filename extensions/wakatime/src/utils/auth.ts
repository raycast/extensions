export const defaultApiUrl = "https://api.wakatime.com/api/v1";

export function isWakaTime(baseUrl: string) {
  const url = new URL(baseUrl);
  return ["https://api.wakatime.com", "https://wakatime.com"].includes(url.origin) && !url.username && !url.password;
}

export function shouldUseOAuth(value: string | undefined, baseUrl: string) {
  return !value?.trim() && isWakaTime(baseUrl);
}

export function authorization(value: string | undefined, baseUrl: string) {
  const credential = value?.trim();
  if (!credential) throw new Error("Enter your server API key in extension preferences.");

  // Custom servers can issue opaque API keys. Keep Basic auth for those and legacy UUID keys.
  const legacyKey = /^(waka_)?[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(credential);
  if (credential.startsWith("waka_tok_") || (isWakaTime(baseUrl) && !legacyKey)) {
    return `Bearer ${credential.replace(/^Bearer\s+/i, "")}`;
  }
  return `Basic ${Buffer.from(credential).toString("base64")}`;
}
