import { environment } from "@raycast/api";

const DEFAULT_TEAK_DEV_APP_URL = "http://localhost:3000";
// The main checkout's local backend API (scripts/deployments.json);
// `bun run dev` passes each checkout's own in TEAK_DEV_API_URL.
const DEFAULT_TEAK_DEV_API_URL = "http://127.0.0.1:4102/api";

const normalizeBaseUrl = (
  label: string,
  rawUrl: string,
  keepPath: boolean,
): string => {
  if (!URL.canParse(rawUrl)) {
    throw new Error(`Invalid ${label}`);
  }
  const parsedUrl = new URL(rawUrl);
  if (!keepPath) {
    parsedUrl.pathname = "";
  }
  parsedUrl.search = "";
  parsedUrl.hash = "";
  return parsedUrl.toString().replace(/\/$/, "");
};

const resolveDevUrl = (
  envValue: unknown,
  fallback: string,
  label: string,
  keepPath = false,
): string => {
  const resolved = typeof envValue === "string" ? envValue.trim() : "";
  return normalizeBaseUrl(label, resolved || fallback, keepPath);
};

// The web app lives at /app on its origin (packages/shared/web/webRoutes.ts).
export const TEAK_APP_URL = "https://teakvault.com/app";
export const TEAK_DEV_APP_URL = `${resolveDevUrl(
  process.env.TEAK_DEV_APP_URL,
  DEFAULT_TEAK_DEV_APP_URL,
  "TEAK_DEV_APP_URL",
)}/app`;
const DEV_API_URL = resolveDevUrl(
  process.env.TEAK_DEV_API_URL,
  DEFAULT_TEAK_DEV_API_URL,
  "TEAK_DEV_API_URL",
  true,
);
const PROD_API_URL = "https://teakvault.com/api";

export const getApiBaseUrl = (): string =>
  environment.isDevelopment ? DEV_API_URL : PROD_API_URL;

export const TEAK_HOME_URL = environment.isDevelopment
  ? TEAK_DEV_APP_URL
  : TEAK_APP_URL;

export const getTeakCardUrl = (cardId: string): string => {
  // The library is the app's root page: https://teakvault.com/app/?card=ID.
  const url = new URL(
    `${environment.isDevelopment ? TEAK_DEV_APP_URL : TEAK_APP_URL}/`,
  );
  url.searchParams.set("card", cardId);
  return url.toString();
};
