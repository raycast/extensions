import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, createElement } from "react";
import { isolatedRoot } from "./atomRoot";
import { seedTeakSignIn } from "./raycastApiMock";
import {
  listPagination,
  mockRaycastUi,
  shownToasts,
  type Undo,
} from "./raycastUiMock";

const transportGlobals = {
  Response,
  Request,
  Headers,
  ReadableStream,
  WritableStream,
  TransformStream,
};
GlobalRegistrator.register();
Object.assign(globalThis, transportGlobals);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const originalFetch = globalThis.fetch;

mockRaycastUi();
const { default: SearchCardsCommand } = await import("../search-cards");

const linkCard = {
  aiSummary: null,
  aiTags: [],
  appUrl: null,
  completedAt: null,
  content: "https://example.com/post",
  createdAt: 1_739_250_000_000,
  fileUrl: null,
  id: "k17abcdefghij1234567890abcdefghij",
  isArchived: false,
  isFavorited: false,
  linkCategory: "article",
  linkPreviewImageUrl: null,
  metadataDescription: null,
  metadataTitle: "A long read",
  title: "A long read",
  notes: null,
  screenshotUrl: null,
  tags: [],
  thumbnailUrl: null,
  type: "link",
  updatedAt: 1_739_250_000_000,
  url: "https://example.com/post",
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let requests: URL[];

const serve = (answer: (url: URL) => unknown[]) => {
  requests = [];
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(url);
    return Promise.resolve(
      Response.json({
        items: answer(url),
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    );
  }) as typeof fetch;
};
const render = async () => {
  await act(async () => root.render(createElement(SearchCardsCommand)));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
};
const press = async (title: string) => {
  const button = Array.from(container.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === title,
  );
  expect(button, `an action named "${title}"`).toBeDefined();
  await act(async () => button?.click());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
};

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = isolatedRoot(createRoot(container));
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  globalThis.fetch = originalFetch;
});
afterAll(() => GlobalRegistrator.unregister());

test("a link row offers archive, done, similar, folder and refresh actions", async () => {
  serve(() => [linkCard]);
  await render();
  const text = container.textContent ?? "";
  for (const title of [
    "A long read",
    "Archive",
    "Mark as Read",
    "More Like This",
    "Add to Folder…",
    "Refresh Details",
    "Show Archive",
    "Shuffle",
  ]) {
    expect(text).toContain(title);
  }
  expect(text).not.toContain("Save Search as Smart Folder…");
});

test("a done, archived link shows its marks and offers the undoing actions", async () => {
  serve(() => [
    { ...linkCard, completedAt: 1_739_250_000_001, isArchived: true },
  ]);
  await render();
  const text = container.textContent ?? "";
  expect(text).toContain("Mark as Not Read");
  expect(text).toContain("Unarchive");
  expect(text).toContain("Archived");
});

test("a text card has no done action", async () => {
  serve(() => [{ ...linkCard, linkCategory: null, type: "text" }]);
  await render();
  expect(container.textContent).not.toContain("Mark as");
  expect(container.textContent).toContain("Archive");
});

test("Shuffle asks the API for a shuffled page with a seed", async () => {
  serve(() => [linkCard]);
  await render();
  await press("Shuffle");
  const shuffled = requests.at(-1);
  expect(shuffled?.searchParams.get("sort")).toBe("shuffle");
  expect(
    Number(shuffled?.searchParams.get("shuffleSeed")),
  ).toBeGreaterThanOrEqual(0);
  const firstSeed = shuffled?.searchParams.get("shuffleSeed");
  await press("Shuffle");
  expect(requests.at(-1)?.searchParams.get("shuffleSeed")).not.toBe(firstSeed);
});

test("Show Archive lists archived cards only", async () => {
  serve(() => [linkCard]);
  await render();
  await press("Show Archive");
  expect(requests.at(-1)?.searchParams.get("archived")).toBe("only");
  expect(container.textContent).toContain("Leave Archive");
});

test("an empty library says when hidden cards may be why", async () => {
  serve((url) => (url.searchParams.get("tag") === "secret" ? [linkCard] : []));
  await render();
  expect(container.textContent).toContain(
    "Some cards are hidden. Search #secret or #hidden to see them.",
  );
});

test("an empty library with nothing hidden keeps the plain message", async () => {
  serve(() => []);
  await render();
  expect(container.textContent).toContain("No cards found");
  expect(container.textContent).not.toContain("Some cards are hidden");
});

test("an empty Archive keeps a way back to the library", async () => {
  serve((url) =>
    url.searchParams.get("archived") === "only" ? [] : [linkCard],
  );
  await render();
  await press("Show Archive");
  expect(container.textContent).toContain("Nothing archived");
  await press("Leave Archive");
  expect(requests.at(-1)?.searchParams.get("archived")).toBeNull();
  expect(container.textContent).toContain("A long read");
});

test("an empty Trash offers Leave Trash, Clear Filters and Reload", async () => {
  serve((url) => (url.searchParams.get("trashed") ? [] : [linkCard]));
  await render();
  await press("Show Trash");
  const text = container.textContent ?? "";
  expect(text).toContain("Trash is empty");
  for (const title of ["Leave Trash", "Clear Filters", "Reload", "Open Teak"]) {
    expect(text).toContain(title);
  }
  await press("Leave Trash");
  expect(container.textContent).toContain("A long read");
});

test("no card shows the other list's actions while Trash loads or closes", async () => {
  const inTrash = { ...linkCard, id: "card_trashed", title: "Thrown away" };
  let answer: (() => void) | undefined;
  let held = false;
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const trashed = new URL(String(input)).searchParams.has("trashed");
    const page = Response.json({
      items: [trashed ? inTrash : linkCard],
      pageInfo: { hasMore: false, nextCursor: null },
    });
    return held
      ? new Promise<Response>((resolve) => {
          answer = () => resolve(page);
        })
      : Promise.resolve(page);
  }) as typeof fetch;
  const arrive = async () => {
    await act(async () => answer?.());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  };
  await render();
  held = true;

  await press("Show Trash");
  expect(container.textContent).not.toContain("A long read");
  expect(container.textContent).not.toContain("Delete Forever");
  await arrive();
  expect(container.textContent).toContain("Thrown away");
  expect(container.textContent).toContain("Delete Forever");

  await press("Leave Trash");
  expect(container.textContent).not.toContain("Thrown away");
  await arrive();
  expect(container.textContent).toContain("A long read");
});

test("a row dates the card by its last save and lists every tag", async () => {
  const { formatDateTime } = await import("../lib/dateFormat");
  const savedAt = linkCard.createdAt + 86_400_000;
  serve(() => [{ ...linkCard, savedAt, tags: ["design", "type", "print"] }]);
  await render();
  const text = container.textContent ?? "";
  expect(text).toContain(`Saved ${formatDateTime(savedAt)}`);
  expect(text).toContain("Tags: design, type, print");
  expect(text).toContain("Also tagged type, print");
});

test("Undo after Move to Trash puts the card back where it was", async () => {
  const older = {
    ...linkCard,
    createdAt: 1_700_000_000_000,
    id: "k17olderolderol1234567890olderolder",
    metadataTitle: "Older card",
    title: "Older card",
  };
  const newer = {
    ...linkCard,
    createdAt: 1_800_000_000_000,
    id: "k17newernewerne1234567890newernewer",
    metadataTitle: "Newer card",
    title: "Newer card",
  };
  serve(() => [older, newer]);
  await render();
  await press("Move to Trash");
  expect(container.textContent).not.toContain("Older card");

  const undo = shownToasts.at(-1)?.primaryAction as Undo | undefined;
  expect(undo, "an Undo action on the toast").toBeDefined();
  await act(async () => undo?.onAction(shownToasts.at(-1)));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  const text = container.textContent ?? "";
  expect(text.indexOf("Older card")).toBeGreaterThan(-1);
  expect(text.indexOf("Older card")).toBeLessThan(text.indexOf("Newer card"));
});

test("Undo in another search asks Teak where the card belongs", async () => {
  const older = {
    ...linkCard,
    createdAt: 1_700_000_000_000,
    id: "k17olderolderol1234567890olderolder",
    metadataTitle: "Older card",
    title: "Older card",
  };
  const newer = {
    ...linkCard,
    createdAt: 1_800_000_000_000,
    id: "k17newernewerne1234567890newernewer",
    metadataTitle: "Newer card",
    title: "Newer card",
  };
  let restored = false;
  serve((url) => {
    restored ||= url.pathname.endsWith("/restore");
    if (url.searchParams.get("sort") !== "shuffle") {
      return [older, newer];
    }
    return restored ? [newer, older] : [newer];
  });
  await render();
  await press("Move to Trash");
  const trashToast = shownToasts.at(-1);
  await press("Shuffle");

  const undo = trashToast?.primaryAction as Undo | undefined;
  await act(async () => undo?.onAction(trashToast));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));

  const text = container.textContent ?? "";
  expect(text.indexOf("Older card")).toBeGreaterThan(
    text.indexOf("Newer card"),
  );
});

test("a favorite that answers after Move to Trash doesn't bring the card back", async () => {
  let answerFavorite: (() => void) | undefined;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (url.pathname.endsWith("/favorite")) {
      return new Promise<Response>((resolve) => {
        answerFavorite = () =>
          resolve(Response.json({ ...linkCard, isFavorited: true }));
      });
    }
    if (method === "DELETE" || url.pathname.endsWith("/restore")) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(
      Response.json({
        items: [linkCard],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    );
  }) as typeof fetch;
  await render();
  await press("Favorite");
  await press("Move to Trash");
  const trashToast = shownToasts.at(-1);
  expect(trashToast?.title).toBe("Moved to Trash");

  await act(async () => answerFavorite?.());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(container.textContent).not.toContain("A long read");

  const undo = trashToast?.primaryAction as Undo | undefined;
  await act(async () => undo?.onAction(trashToast));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(container.textContent).toContain("A long read");
});

test("a favorite that answers after Trash and a reload still stays out", async () => {
  let answerFavorite: (() => void) | undefined;
  let trashed = false;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (url.pathname.endsWith("/favorite")) {
      return new Promise<Response>((resolve) => {
        answerFavorite = () =>
          resolve(Response.json({ ...linkCard, isFavorited: true }));
      });
    }
    if (method === "DELETE") {
      trashed = true;
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    const items = trashed ? [] : [linkCard];
    return Promise.resolve(
      Response.json({ items, pageInfo: { hasMore: false, nextCursor: null } }),
    );
  }) as typeof fetch;
  await render();
  await press("Favorite");
  await press("Move to Trash");
  await press("Reload");

  await act(async () => answerFavorite?.());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(container.textContent).not.toContain("A long read");
});

test("a trashed card that comes back on a later page takes updates again", async () => {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    if (url.pathname.endsWith("/favorite")) {
      return Promise.resolve(Response.json({ ...linkCard, isFavorited: true }));
    }
    if (method === "DELETE") {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    const nextPage = url.searchParams.get("cursor") === "page-2";
    return Promise.resolve(
      Response.json({
        items: [linkCard],
        pageInfo: nextPage
          ? { hasMore: false, nextCursor: null }
          : { hasMore: true, nextCursor: "page-2" },
      }),
    );
  }) as typeof fetch;
  await render();
  await press("Move to Trash");
  expect(container.textContent).not.toContain("A long read");

  await act(async () => listPagination.onLoadMore?.());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  expect(container.textContent).toContain("A long read");
  await press("Favorite");
  expect(container.textContent).toContain("Unfavorite");
});

test.each(["succeeds", "fails"])(
  "a later page of a replaced list that %s changes nothing",
  async (outcome) => {
    const other = { ...linkCard, id: "card_other", title: "Another read" };
    let answerPage: ((response: Response) => void) | undefined;
    let answerFavorite: (() => void) | undefined;
    let trashed = false;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/favorite")) {
        return new Promise<Response>((resolve) => {
          answerFavorite = () =>
            resolve(Response.json({ ...linkCard, isFavorited: true }));
        });
      }
      if (init?.method === "DELETE") {
        trashed = true;
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.searchParams.has("cursor")) {
        return new Promise<Response>((resolve) => {
          answerPage = resolve;
        });
      }
      return Promise.resolve(
        Response.json({
          items: trashed ? [other] : [linkCard, other],
          pageInfo: { hasMore: true, nextCursor: "page-2" },
        }),
      );
    }) as typeof fetch;
    const settle = () =>
      act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    await render();
    await press("Favorite");
    await act(async () => listPagination.onLoadMore?.());
    await press("Move to Trash");
    await press("Shuffle");
    shownToasts.length = 0;

    await act(async () =>
      answerPage?.(
        outcome === "succeeds"
          ? Response.json({
              items: [linkCard],
              pageInfo: { hasMore: false, nextCursor: null },
            })
          : Response.json({ code: "INVALID_INPUT" }, { status: 400 }),
      ),
    );
    await settle();
    expect(shownToasts).toEqual([]);
    await act(async () => answerFavorite?.());
    await settle();
    expect(container.textContent).toContain("Another read");
    expect(container.textContent).not.toContain("A long read");
  },
);

/** Holds a favorite's answer until it is let go. */
const serveHeldFavorite = (cardsFor: (url: URL) => unknown[]) => {
  const held: { answer?: () => void } = {};
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/favorite")) {
      return new Promise<Response>((resolve) => {
        held.answer = () =>
          resolve(Response.json({ ...linkCard, isFavorited: true }));
      });
    }
    return Promise.resolve(
      Response.json({
        items: cardsFor(url),
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    );
  }) as typeof fetch;
  return held;
};
const letGo = async (held: { answer?: () => void }) => {
  expect(held.answer).toBeDefined();
  await act(async () => held.answer?.());
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
};

test("a favorite that answers in Trash adds no live card there", async () => {
  const held = serveHeldFavorite((url) =>
    url.searchParams.get("trashed") ? [] : [linkCard],
  );
  await render();
  await press("Favorite");
  await press("Show Trash");
  await letGo(held);
  expect(container.textContent).toContain("Trash is empty");
  expect(container.textContent).not.toContain("Delete Forever");
});

test("a favorite that answers in another search isn't added to it", async () => {
  const other = { ...linkCard, id: "card_other", title: "Another read" };
  const held = serveHeldFavorite((url) =>
    url.searchParams.get("sort") === "shuffle" ? [other] : [linkCard],
  );
  await render();
  await press("Favorite");
  await press("Shuffle");
  await letGo(held);
  expect(container.textContent).toContain("Another read");
  expect(container.textContent).not.toContain("A long read");
});

test("a restore that answers in the library leaves the card there", async () => {
  let answerRestore: (() => void) | undefined;
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/restore")) {
      return new Promise<Response>((resolve) => {
        answerRestore = () => resolve(new Response(null, { status: 204 }));
      });
    }
    const trashed = url.searchParams.get("trashed");
    return Promise.resolve(
      Response.json({
        items: [trashed ? { ...linkCard, isDeleted: true } : linkCard],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    );
  }) as typeof fetch;
  await render();
  await press("Show Trash");
  await press("Restore");
  await press("Clear Filters");
  expect(container.textContent).toContain("Move to Trash");
  await letGo({ answer: answerRestore });
  expect(container.textContent).toContain("A long read");
});

test("another account starts with an empty search", async () => {
  serve(() => [linkCard]);
  await render();
  await press("Show Archive");
  expect(requests.at(-1)?.searchParams.get("archived")).toBe("only");

  // Another command signs in to another account.
  await seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });
  try {
    await press("Shuffle");
    expect(requests.at(-1)?.searchParams.get("archived")).toBeNull();
    expect(container.textContent).not.toContain("Leave Archive");
  } finally {
    await seedTeakSignIn({ accessToken: "test-access-token" });
  }
});

/** Another command signs in to another account while `work` runs. */
const withAnotherAccount = async (work: () => Promise<void>) => {
  await seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });
  try {
    await work();
  } finally {
    await seedTeakSignIn({ accessToken: "test-access-token" });
  }
};

test("an answer for the last account adds nothing to the next one's list", async () => {
  const other = { ...linkCard, id: "card_other", title: "Another read" };
  let account = "first";
  const held = serveHeldFavorite(() =>
    account === "first" ? [linkCard] : [other],
  );
  await render();
  await press("Favorite");
  account = "second";
  await withAnotherAccount(async () => {
    // Refused, and the list is read again with the same empty search.
    await press("Archive");
    expect(container.textContent).toContain("Another read");
    await letGo(held);
    expect(container.textContent).not.toContain("A long read");
  });
});

test("Undo for a card of the last account isn't sent to the next", async () => {
  const sent: string[] = [];
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      sent.push(`${method} ${new Headers(init?.headers).get("authorization")}`);
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(
      Response.json({
        items: [linkCard],
        pageInfo: { hasMore: false, nextCursor: null },
      }),
    );
  }) as typeof fetch;
  await render();
  await press("Move to Trash");
  const toast = shownToasts.at(-1);
  await withAnotherAccount(async () => {
    await press("Reload");
    await act(async () =>
      (toast?.primaryAction as Undo | undefined)?.onAction(toast),
    );
    expect(sent).toEqual(["DELETE Bearer test-access-token"]);
    expect(shownToasts.at(-1)?.title).toBe("Couldn't restore");
  });
});
