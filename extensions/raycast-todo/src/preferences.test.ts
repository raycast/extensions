import assert from "node:assert/strict";
import test from "node:test";

import { normalizePreferences, validatePreferences } from "./preferences";

test("normalizePreferences trims values and strips trailing slashes from URLs", () => {
  const preferences = normalizePreferences({
    yandexToken: " token ",
    yandexOrgId: " org ",
    yandexQueue: " queue ",
    yandexBoardId: " 123 ",
    yandexApiUrl: "https://api.tracker.yandex.net/",
    yandexTrackerUrl: "https://tracker.yandex.ru///",
  });

  assert.deepEqual(preferences, {
    yandexToken: "token",
    yandexOrgId: "org",
    yandexQueue: "queue",
    yandexBoardId: "123",
    yandexApiUrl: "https://api.tracker.yandex.net",
    yandexTrackerUrl: "https://tracker.yandex.ru",
  });
});

test("validatePreferences reports missing values and invalid URLs", () => {
  const errors = validatePreferences({
    yandexToken: "",
    yandexOrgId: "",
    yandexQueue: "",
    yandexBoardId: undefined,
    yandexApiUrl: "not-a-url",
    yandexTrackerUrl: "ftp://tracker.yandex.ru",
  });

  assert.deepEqual(errors, [
    "Yandex Tracker API token is required.",
    "Yandex Tracker organization ID is required.",
    "Yandex Tracker queue key is required.",
    "Yandex Tracker API URL must be a valid http(s) URL.",
    "Yandex Tracker web URL must be a valid http(s) URL.",
  ]);
});
