import { describe, expect, test } from "bun:test";

import { AUTO_PAGE_LIMIT, loadPage, nextPageAction, type Generation } from "./paging";

function deferred<T>(): { readonly promise: Promise<T>; resolve: (value: T) => void; reject: (error: Error) => void } {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe("loadPage", () => {
  test("returns the page when no refresh started meanwhile", async () => {
    const generation: Generation = { current: 0 };
    expect(await loadPage(generation, async () => ["row"])).toEqual({ stale: false, value: ["row"] });
  });

  test("discards a page that finishes after a refresh started", async () => {
    const generation: Generation = { current: 0 };
    const page = deferred<string[]>();
    const pending = loadPage(generation, () => page.promise);
    generation.current += 1;
    page.resolve(["archived row"]);
    expect(await pending).toEqual({ stale: true });
  });

  test("drops the error of a discarded page and reports a current one", async () => {
    const generation: Generation = { current: 0 };
    const stale = deferred<string[]>();
    const pending = loadPage(generation, () => stale.promise);
    generation.current += 1;
    stale.reject(new Error("offline"));
    expect(await pending).toEqual({ stale: true });
    await expect(loadPage(generation, () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  });
});

describe("nextPageAction", () => {
  const sparse = { rows: 2, pageSize: 25, hasMore: true, failed: false };

  test("loads the next page by itself only up to the cap, then offers Load More", () => {
    expect(nextPageAction({ ...sparse, automaticPages: 0 })).toBe("load");
    expect(nextPageAction({ ...sparse, automaticPages: AUTO_PAGE_LIMIT - 1 })).toBe("load");
    expect(nextPageAction({ ...sparse, automaticPages: AUTO_PAGE_LIMIT })).toBe("offer");
  });

  test("offers Load More after a failure, even when the rows fill a page", () => {
    expect(nextPageAction({ ...sparse, automaticPages: 0, failed: true })).toBe("offer");
    expect(nextPageAction({ ...sparse, rows: 25, automaticPages: 0, failed: true })).toBe("offer");
  });

  test("leaves a full page to scrolling and stops at the end", () => {
    expect(nextPageAction({ ...sparse, rows: 25, automaticPages: 0 })).toBe("none");
    expect(nextPageAction({ ...sparse, hasMore: false, automaticPages: AUTO_PAGE_LIMIT, failed: true })).toBe("none");
  });
});
