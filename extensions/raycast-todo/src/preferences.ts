export interface RawPreferences {
  yandexToken: string;
  yandexOrgId: string;
  yandexQueue: string;
  yandexBoardId?: string;
  yandexApiUrl: string;
  yandexTrackerUrl: string;
}

export interface Preferences {
  yandexToken: string;
  yandexOrgId: string;
  yandexQueue: string;
  yandexBoardId?: string;
  yandexApiUrl: string;
  yandexTrackerUrl: string;
}

export function normalizePreferences(raw: RawPreferences): Preferences {
  return {
    yandexToken: raw.yandexToken.trim(),
    yandexOrgId: raw.yandexOrgId.trim(),
    yandexQueue: raw.yandexQueue.trim(),
    yandexBoardId: raw.yandexBoardId?.trim() || undefined,
    yandexApiUrl: trimTrailingSlash(raw.yandexApiUrl),
    yandexTrackerUrl: trimTrailingSlash(raw.yandexTrackerUrl),
  };
}

export function validatePreferences(preferences: Preferences): string[] {
  const errors: string[] = [];

  if (!preferences.yandexToken) {
    errors.push("Yandex Tracker API token is required.");
  }

  if (!preferences.yandexOrgId) {
    errors.push("Yandex Tracker organization ID is required.");
  }

  if (!preferences.yandexQueue) {
    errors.push("Yandex Tracker queue key is required.");
  }

  if (!isHttpUrl(preferences.yandexApiUrl)) {
    errors.push("Yandex Tracker API URL must be a valid http(s) URL.");
  }

  if (!isHttpUrl(preferences.yandexTrackerUrl)) {
    errors.push("Yandex Tracker web URL must be a valid http(s) URL.");
  }

  return errors;
}

function trimTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
