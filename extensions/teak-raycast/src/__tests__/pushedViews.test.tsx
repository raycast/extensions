import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { Effect } from "effect";
import { act, createElement, type ReactNode, useState } from "react";
import type { RaycastCard } from "../lib/api";
import { isolatedRoot } from "./atomRoot";
import { seedTeakSignIn } from "./raycastApiMock";
import { mockRaycastUi, navigation, setFormValues } from "./raycastUiMock";

const transportGlobals = { Headers, ReadableStream, Request, Response };
GlobalRegistrator.register();
Object.assign(globalThis, transportGlobals);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const originalFetch = globalThis.fetch;
mockRaycastUi();
const { CardDetail } = await import("../components/CardDetail");
const { EditCardForm } = await import("../components/EditCardForm");
const { SmartFolderForm } = await import("../components/SmartFolderForm");
const { signOutTeak, teakAccessToken } = await import("../lib/oauth");

const card: RaycastCard = {
  aiSummary: null,
  aiTags: [],
  appUrl: null,
  content: "A note",
  createdAt: 1_739_250_000_000,
  fileUrl: null,
  id: "k17abcdefghij1234567890abcdefghij",
  isFavorited: false,
  linkPreviewImageUrl: null,
  metadataDescription: null,
  metadataTitle: null,
  notes: null,
  screenshotUrl: null,
  tags: [],
  thumbnailUrl: null,
  title: "A note",
  type: "text",
  updatedAt: 1_739_250_000_000,
  url: null,
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let changes: string[];

const seeAccount = () => Effect.runPromise(teakAccessToken);
const settle = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const signInAsAnother = () =>
  seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });

beforeEach(async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = isolatedRoot(createRoot(container));
  changes = [];
  navigation.pops = 0;
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") {
      changes.push(`${method} ${new URL(String(input)).pathname}`);
    }
    return Promise.resolve(Response.json(card));
  }) as typeof fetch;
  await seedTeakSignIn();
  await seeAccount();
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  navigation.onPop = undefined;
  globalThis.fetch = originalFetch;
  await seedTeakSignIn();
  await seeAccount();
});
afterAll(() => GlobalRegistrator.unregister());

test("every view opened from another closes for another account", () => {
  const sourceRoot = join(import.meta.dir, "..");
  const sources = readdirSync(sourceRoot, { recursive: true })
    .map(String)
    .filter((file) => file.endsWith(".tsx") && !file.includes("__tests__"))
    .map((file) => readFileSync(join(sourceRoot, file), "utf8"));
  const opened = new Set(
    sources.flatMap((source) =>
      [...source.matchAll(/(?:target=\{|push\()\s*<(\w+)/g)].map(
        ([, name]) => name ?? "",
      ),
    ),
  );
  expect(opened.size).toBeGreaterThanOrEqual(9);

  const careless = [...opened].filter((name) => {
    const body = sources
      .map((source) => source.split(`function ${name}(`)[1])
      .find((rest) => rest !== undefined)
      ?.split(/\n(?:export )?(?:default )?function /)[0];
    return !body?.includes("usePushedView()");
  });
  expect(careless).toEqual([]);
});

test("a stack of views closes down to the first", async () => {
  const views = [
    createElement("p", { key: "first" }, "The first view"),
    createElement(CardDetail, {
      card,
      key: "detail",
      onCardDeleted: () => undefined,
      onCardRestored: () => undefined,
      onCardUpdated: () => undefined,
      onNavigateBackAfterDelete: () => undefined,
    }),
    createElement(EditCardForm, {
      card,
      key: "edit",
      onCardUpdated: () => undefined,
    }),
    createElement(SmartFolderForm, { key: "folder", query: "tag:work" }),
  ];
  const Stack = (): ReactNode => {
    const [stack, setStack] = useState(views);
    navigation.onPop = () => setStack((shown) => shown.slice(0, -1));
    return stack;
  };
  await act(async () => root.render(createElement(Stack)));
  await settle();
  expect(container.textContent).toContain("Create Smart Folder");

  await signInAsAnother();
  await act(async () => void (await seeAccount()));
  await settle();
  expect(container.textContent).toBe("The first view");
  expect(navigation.pops).toBe(3);
});

test.each([
  [
    "Edit Card",
    () => createElement(EditCardForm, { card, onCardUpdated: () => undefined }),
    { aiTags: [], content: "Changed", notes: "", tags: "" },
  ],
  [
    "Save as Smart Folder",
    () => createElement(SmartFolderForm, { query: "tag:work" }),
    { name: "Work" },
  ],
] as const)(
  "%s sends nothing for another account, on a second try either",
  async (_name, form, values) => {
    setFormValues(values);
    await act(async () => root.render(form()));
    await signInAsAnother();
    for (const attempt of ["first", "second"]) {
      await act(async () => container.querySelector("button")?.click());
      await settle();
      expect(changes, `${attempt} try`).toEqual([]);
    }
    expect(navigation.pops).toBe(1);
  },
);

test("Sign Out leaves an account another command signed in to", async () => {
  await signInAsAnother();
  await expect(Effect.runPromise(signOutTeak)).rejects.toMatchObject({
    code: "ACCOUNT_CHANGED",
  });
  expect(changes).toEqual([]);
  expect(await seeAccount()).toBe("second");
});
