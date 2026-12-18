import assert from "node:assert/strict";
import test from "node:test";
import { getFocusedTabUrl } from "../src/lib/browser-url.ts";

type Tab = { id: number; url: string; active: boolean };

function browser(
  tabs: Tab[],
  focusedTitle: string,
  liveTitles: Record<number, string>,
) {
  const selectors: string[] = [];
  return {
    api: {
      getTabs: async () => tabs,
      getContent: async ({
        cssSelector,
        tabId,
      }: {
        cssSelector: string;
        tabId?: number;
      }) => {
        selectors.push(cssSelector);
        if (tabId === undefined) return focusedTitle;
        if (!(tabId in liveTitles)) throw new Error("Cannot access tab");
        return liveTitles[tabId];
      },
    },
    selectors,
  };
}

const other: Tab = { id: 1, url: "https://a.test", active: true };
const market: Tab = {
  id: 2,
  url: "https://polymarket.com/event/x",
  active: true,
};

test("uses the only active tab without reading page content", async () => {
  const b = browser([{ ...other, active: false }, market], "", {});
  assert.equal(await getFocusedTabUrl(b.api), market.url);
  assert.equal(b.selectors.length, 0);
});

test("picks the focused window's tab by matching live document titles", async () => {
  const b = browser([other, market], "  Will X\n happen? ", {
    1: "Other page",
    2: "Will X happen?",
  });
  assert.equal(await getFocusedTabUrl(b.api), market.url);
  assert.ok(b.selectors.every((selector) => selector === "head > title"));
});

test("fails when a candidate tab cannot be read", async () => {
  const b = browser([other, market], "Will X happen?", { 2: "Will X happen?" });
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails when the focused title changes during the lookup", async () => {
  const b = browser([other, market], "Will X happen?", {
    1: "Other page",
    2: "Will X happen?",
  });
  const getContent = b.api.getContent;
  let focusedReads = 0;
  b.api.getContent = async (options) =>
    options.tabId === undefined && ++focusedReads > 1
      ? "Other page"
      : getContent(options);
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails when the matched tab navigates during the lookup", async () => {
  const b = browser([other, market], "Will X happen?", {
    1: "Other page",
    2: "Will X happen?",
  });
  let tabReads = 0;
  b.api.getTabs = async () =>
    ++tabReads > 1
      ? [other, { ...market, url: "https://polymarket.com/y" }]
      : [other, market];
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails when the focused window switches tabs during the lookup", async () => {
  const b = browser([other, market], "Will X happen?", {
    1: "Other page",
    2: "Will X happen?",
  });
  let tabReads = 0;
  b.api.getTabs = async () =>
    ++tabReads > 1
      ? [
          { ...other, active: false },
          { id: 3, url: "https://c.test", active: true },
          market,
        ]
      : [other, market];
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails instead of guessing when the focused tab is ambiguous", async () => {
  const b = browser([other, market], "Same", { 1: "Same", 2: "Same" });
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails when the focused document has no title", async () => {
  const b = browser([other, market], "", { 1: "", 2: "" });
  await assert.rejects(
    getFocusedTabUrl(b.api),
    /Couldn't identify the focused/,
  );
});

test("fails when no tab is open", async () => {
  await assert.rejects(
    getFocusedTabUrl(browser([], "", {}).api),
    /No open browser tab/,
  );
});
