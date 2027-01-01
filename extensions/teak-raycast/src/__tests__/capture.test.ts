import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRaycastApiMock, seedTeakSignIn } from "./raycastApiMock";
import { mockSignedInTeak } from "./signedInMock";

interface ToastState {
  message?: string;
  primaryAction?: { title: string };
  style?: string;
  title?: string;
}

const toasts: ToastState[] = [];
let tabs: { active: boolean; title?: string; url: string }[] = [];

mockSignedInTeak();
mock.module("@raycast/api", () => ({
  ...createRaycastApiMock(false),
  BrowserExtension: { getTabs: () => Promise.resolve(tabs) },
  environment: { canAccess: () => true, isDevelopment: false },
  open: () => Promise.resolve(),
  showToast: (options: ToastState) => {
    const toast = { ...options };
    toasts.push(toast);
    return Promise.resolve(toast);
  },
  Toast: {
    Style: { Animated: "animated", Failure: "failure", Success: "success" },
  },
}));

const { default: saveCurrentBrowserTab } =
  await import("../save-current-browser-tab");
const { runTeak } = await import("../lib/api");
const { saveCardWithFeedback, saveFilesWithFeedback } =
  await import("../lib/capture");

const card = {
  appUrl: "https://teakvault.com/app/?card=card_1",
  id: "card_1",
  type: "link",
  content: "https://example.com/post",
  notes: null,
  url: "https://example.com/post",
  tags: [],
  aiTags: [],
  aiSummary: null,
  isFavorited: false,
  createdAt: 1_700_000_000_000,
  savedAt: 1_760_000_000_000,
  updatedAt: 1_760_000_000_000,
  fileUrl: null,
  thumbnailUrl: null,
  screenshotUrl: null,
  linkPreviewImageUrl: null,
  metadataTitle: "A post",
  title: "A post",
  metadataDescription: null,
};

const requests: { body?: unknown; method: string; path: string }[] = [];
const answerSaves = (outcome: Record<string, unknown>) => {
  globalThis.fetch = mock((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      method: init?.method ?? "GET",
      path: url.pathname.replace(/^\/api/, ""),
    });
    if (init?.method === "POST" && url.pathname.endsWith("/v1/cards")) {
      return Promise.resolve(
        Response.json({
          appUrl: card.appUrl,
          card,
          cardId: card.id,
          status: "created",
          ...outcome,
        }),
      );
    }
    return Promise.resolve(
      Response.json({ error: "unexpected" }, { status: 500 }),
    );
  }) as unknown as typeof fetch;
};

const originalFetch = globalThis.fetch;
beforeEach(() => {
  toasts.length = 0;
  requests.length = 0;
  tabs = [{ active: true, title: "A post", url: "https://example.com/post" }];
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("Save Current Browser Tab", () => {
  test("a tab already in Teak is saved again and moves to the top", async () => {
    answerSaves({ resaved: true });
    await saveCurrentBrowserTab();

    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /v1/cards",
    ]);
    expect(requests[0]?.body).toMatchObject({
      content: "https://example.com/post",
      url: "https://example.com/post",
    });
    expect(toasts.at(-1)).toMatchObject({
      message: "Moved to the top",
      primaryAction: { title: "Open Card" },
      style: "success",
      title: "Already saved",
    });
  });

  test("a new tab is saved", async () => {
    answerSaves({});
    await saveCurrentBrowserTab();
    expect(requests).toHaveLength(1);
    expect(toasts.at(-1)).toMatchObject({
      message: undefined,
      style: "success",
      title: "Saved to Teak",
    });
  });
});

describe("saveCardWithFeedback", () => {
  test("says when a re-saved link came back from Archive", async () => {
    answerSaves({ resaved: true, wasArchived: true });
    const result = await runTeak(
      saveCardWithFeedback(
        {
          content: "https://example.com/post",
          url: "https://example.com/post",
        },
        { loadingTitle: "Saving clipboard..." },
      ),
      "silent",
    );
    expect(result?.resaved).toBe(true);
    expect(toasts.at(-1)).toMatchObject({
      message: "Moved back from Archive",
      title: "Already saved",
    });
  });
});

test("a file that can't be read doesn't stop the ones after it", async () => {
  const folder = mkdtempSync(join(tmpdir(), "teak-raycast-"));
  const [first, missing, last] = ["a.txt", "b.txt", "c.txt"].map((name) =>
    join(folder, name),
  ) as [string, string, string];
  writeFileSync(first, "one");
  writeFileSync(last, "three");
  const uploaded: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mock((input: RequestInfo | URL, init?: RequestInit) => {
    const { hostname, pathname } = new URL(String(input));
    if (hostname === "files.example") {
      return Promise.resolve(
        new Response(null, { headers: { etag: '"etag"' } }),
      );
    }
    if (pathname.endsWith("/v1/uploads")) {
      uploaded.push(JSON.parse(String(init?.body)).fileName);
      return Promise.resolve(
        Response.json({
          expiresIn: 900,
          fileKey: "users/u/file",
          maxFileSize: 104_857_600,
          method: "PUT",
          uploadUrl: "https://files.example/put",
        }),
      );
    }
    return Promise.resolve(
      Response.json({
        appUrl: card.appUrl,
        card,
        cardId: card.id,
        status: "created",
      }),
    );
  }) as unknown as typeof fetch;

  try {
    const saved = await runTeak(
      saveFilesWithFeedback([first, missing, last], "raycast_finder"),
      "silent",
    );
    expect(uploaded).toEqual(["a.txt", "c.txt"]);
    expect(saved).toHaveLength(2);
    expect(toasts.at(-1)).toMatchObject({
      message: "A file couldn't be read. It may have been moved or deleted.",
      style: "success",
      title: "Saved 2 of 3 files",
    });
  } finally {
    globalThis.fetch = originalFetch;
    rmSync(folder, { force: true, recursive: true });
  }
});

test("files stop uploading when another account signs in between two", async () => {
  const folder = mkdtempSync(join(tmpdir(), "teak-raycast-"));
  const files = ["a.txt", "b.txt", "c.txt"].map((name) => join(folder, name));
  for (const file of files) {
    writeFileSync(file, "text");
  }
  const senders: (string | null)[] = [];
  globalThis.fetch = mock(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const { hostname, pathname } = new URL(String(input));
      if (hostname === "files.example") {
        return new Response(null, { headers: { etag: '"etag"' } });
      }
      senders.push(new Headers(init?.headers).get("authorization"));
      if (pathname.endsWith("/v1/uploads")) {
        return Response.json({
          expiresIn: 900,
          fileKey: "users/u/file",
          maxFileSize: 104_857_600,
          method: "PUT",
          uploadUrl: "https://files.example/put",
        });
      }
      // The first file is saved; no request is refused.
      await seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });
      return Response.json({
        appUrl: card.appUrl,
        card,
        cardId: card.id,
        status: "created",
      });
    },
  ) as unknown as typeof fetch;

  try {
    const saved = await runTeak(
      saveFilesWithFeedback(files, "raycast_finder"),
      "silent",
    );
    expect(saved).toHaveLength(1);
    expect(senders).toEqual([
      "Bearer test-access-token",
      "Bearer test-access-token",
    ]);
    expect(toasts.at(-1)).toMatchObject({
      message: "Your Teak account changed, so the rest weren't uploaded.",
      title: "Saved 1 of 3 files",
    });
  } finally {
    rmSync(folder, { force: true, recursive: true });
    mockSignedInTeak();
  }
});
