import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, createElement } from "react";
import { isolatedRoot } from "./atomRoot";
import { seedTeakSignIn } from "./raycastApiMock";
import {
  copiedText,
  fields,
  mockRaycastUi,
  setClipboard,
  setFormValues,
  shownToasts,
  type Undo,
} from "./raycastUiMock";

const transportGlobals = { Headers, ReadableStream, Request, Response };
GlobalRegistrator.register();
Object.assign(globalThis, transportGlobals);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import("react-dom/client");
mockRaycastUi();
const { default: QuickSaveCommand } = await import("../quick-save");

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

const settle = () =>
  act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
const contentField = () =>
  container.querySelector('[data-name="Form.TextArea"]')?.textContent ?? "";

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = isolatedRoot(createRoot(container));
});
afterEach(async () => {
  await act(() => {
    root.unmount();
    return Promise.resolve();
  });
  container.remove();
});
afterAll(() => GlobalRegistrator.unregister());

test("fills Content with copied text", async () => {
  setClipboard({ text: "https://example.com/article" });
  await act(() => {
    root.render(createElement(QuickSaveCommand));
    return Promise.resolve();
  });
  await settle();
  expect(contentField()).toContain("https://example.com/article");
});

test("leaves Content empty when a file is copied", async () => {
  setClipboard({ file: "/Users/me/Report.docx", text: "Report.docx" });
  await act(() => {
    root.render(createElement(QuickSaveCommand));
    return Promise.resolve();
  });
  await settle();
  expect(contentField()).not.toContain("Report.docx");
});

test("a save clears what it saved and keeps what was typed meanwhile", async () => {
  setClipboard({ text: "First note" });
  const originalFetch = globalThis.fetch;
  let answerSave: (() => void) | undefined;
  globalThis.fetch = (() =>
    new Promise<Response>((resolve) => {
      answerSave = () =>
        resolve(
          Response.json({ appUrl: null, cardId: "card_1", status: "created" }),
        );
    })) as unknown as typeof fetch;
  try {
    await act(async () => root.render(createElement(QuickSaveCommand)));
    await settle();
    await act(async () => fields.get("tags")?.("work"));
    setFormValues({ content: "First note", notes: "", tags: "work" });
    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent?.trim() === "Save to Teak")
        ?.click();
    });
    await settle();
    await act(async () => fields.get("content")?.("Second note"));
    expect(answerSave).toBeDefined();
    await act(async () => answerSave?.());
    await settle();
    expect(contentField()).toContain("Second note");
    expect(container.textContent).not.toContain("work");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("another account starts with an empty form, and the draft can be copied", async () => {
  setClipboard({ text: "Copied earlier" });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (() => {
    requests += 1;
    return Promise.reject(new Error("Nothing may be sent"));
  }) as unknown as typeof fetch;
  await act(async () => root.render(createElement(QuickSaveCommand)));
  await settle();
  await act(async () => {
    fields.get("content")?.("A private draft");
    fields.get("tags")?.("secret plans");
    fields.get("notes")?.("For me");
  });
  expect(container.textContent).toContain("A private draft");
  await seedTeakSignIn({ accessToken: "second", ownerId: "user_2" });
  try {
    setFormValues({
      content: "A private draft",
      notes: "For me",
      tags: "secret plans",
    });
    await act(async () => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent?.trim() === "Save to Teak")
        ?.click();
    });
    await settle();
    for (const text of [
      "A private draft",
      "secret plans",
      "For me",
      "Copied earlier",
    ]) {
      expect(container.textContent).not.toContain(text);
    }
    expect(requests).toBe(0);
    expect(shownToasts.at(-1)).toMatchObject({
      primaryAction: { title: "Copy Draft" },
      title: "Save failed",
    });
    const copy = shownToasts.at(-1)?.primaryAction as Undo | undefined;
    await copy?.onAction(undefined);
    expect(copiedText()).toBe("A private draft\n\nFor me\n\nsecret plans");
  } finally {
    globalThis.fetch = originalFetch;
    await seedTeakSignIn({ accessToken: "test-access-token" });
  }
});
