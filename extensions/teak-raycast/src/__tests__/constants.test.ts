import { describe, expect, mock, test } from "bun:test";
import { createRaycastApiMock } from "./raycastApiMock";

mock.module("@raycast/api", () => createRaycastApiMock(true));

const loadLocalConstants = () =>
  import(`../lib/constants?local=${crypto.randomUUID()}`);

describe("raycast local constants", () => {
  test("uses the canonical local app URL in development", async () => {
    const { TEAK_DEV_APP_URL, TEAK_HOME_URL } = await loadLocalConstants();
    expect(TEAK_DEV_APP_URL).toBe("http://localhost:3000/app");
    expect(TEAK_HOME_URL).toBe("http://localhost:3000/app");
  });

  test("uses the main checkout's local API in development", async () => {
    const { getApiBaseUrl } = await loadLocalConstants();
    expect(getApiBaseUrl()).toBe("http://127.0.0.1:4102/api");
  });

  test("builds local card URLs from the local app origin", async () => {
    const { getTeakCardUrl } = await loadLocalConstants();
    expect(getTeakCardUrl("card_123")).toBe(
      "http://localhost:3000/app/?card=card_123",
    );
  });
});
