import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, createElement } from "react";
import type { RaycastCard } from "../lib/api";
import { isolatedRoot } from "./atomRoot";
import { mockRaycastUi, navigation, setFormValues } from "./raycastUiMock";

const transportGlobals = { Headers, ReadableStream, Request, Response };
GlobalRegistrator.register();
Object.assign(globalThis, transportGlobals);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
const originalFetch = globalThis.fetch;
mockRaycastUi();
const { EditCardForm } = await import("../components/EditCardForm");

const card: RaycastCard = {
  aiSummary: null,
  aiTags: ["idea"],
  appUrl: null,
  content: "A note",
  createdAt: 1_739_250_000_000,
  fileUrl: null,
  id: "k17abcdefghij1234567890abcdefghij",
  isFavorited: false,
  linkPreviewImageUrl: null,
  metadataDescription: null,
  metadataTitle: null,
  notes: "Read later",
  screenshotUrl: null,
  tags: ["work", "draft"],
  thumbnailUrl: null,
  title: "A note",
  type: "text",
  updatedAt: 1_739_250_000_000,
  url: null,
};
const untouched = {
  aiTags: ["idea"],
  content: "A note",
  notes: "Read later",
  tags: "work, draft",
};

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let sent: unknown[];
let answer: () => Promise<void>;

beforeEach(async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = isolatedRoot(createRoot(container));
  sent = [];
  answer = () => Promise.resolve();
  navigation.pops = 0;
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return answer().then(() => Response.json(card));
  }) as typeof fetch;
  await act(async () =>
    root.render(
      createElement(EditCardForm, { card, onCardUpdated: () => undefined }),
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  globalThis.fetch = originalFetch;
});
afterAll(() => GlobalRegistrator.unregister());

const settle = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const save = async (values: Record<string, unknown>) => {
  setFormValues({ ...untouched, ...values });
  await act(async () => container.querySelector("button")?.click());
  await settle();
};

test.each([
  [{ content: "A longer note" }, { content: "A longer note" }],
  [{ notes: "" }, { notes: null }],
  [{ tags: "work" }, { tags: ["work"] }],
  [{ aiTags: [] }, { removeAiTags: ["idea"] }],
])("saving %j sends only that", async (values, body) => {
  await save(values);
  expect(sent).toEqual([body]);
  expect(navigation.pops).toBe(1);
});

test("saving no change sends nothing and closes the form", async () => {
  await save({});
  expect(sent).toEqual([]);
  expect(navigation.pops).toBe(1);
});

test("an answer after the form is left closes no other view", async () => {
  let release: (() => void) | undefined;
  answer = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  await save({ content: "A longer note" });
  await act(async () => root.render(null));
  await act(async () => release?.());
  await settle();
  expect(sent).toHaveLength(1);
  expect(navigation.pops).toBe(0);
});
