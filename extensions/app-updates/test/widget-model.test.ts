import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { mergeScan, updateId } from "../src/utils/sources";
import type { AppUpdate, UpdateSource } from "../src/utils/types";
import {
  FRESH_MS,
  MAX_ROWS,
  checkedLabel,
  emptyState,
  isFresh,
  missingTool,
  orderUpdates,
  sameStored,
  sourceTooltip,
  widgetRows,
  withinBudget,
} from "../src/utils/widget-model";

/** 9 Dec 2026, 14:05 UTC: the tests run with TZ=UTC and an en-GB locale. */
const NOW = Date.UTC(2026, 11, 9, 14, 5);
const MINUTE = 60 * 1000;

const app = (name: string, source: UpdateSource): AppUpdate => ({
  name,
  source,
  currentVersion: "1.0",
  latestVersion: "1.1",
});

const names = (updates: AppUpdate[]) => updates.map((u) => `${u.source}:${u.name}`);
const ALL_TOOLS = { brew: true, mas: true };

describe("orderUpdates", () => {
  test("Check Updates' groups, Homebrew then Sparkle then App Store, by name within each", () => {
    const stored = [
      app("Xcode", "mas"),
      app("Arc", "sparkle"),
      app("zed", "cask"),
      app("Bear", "mas"),
      app("alacritty", "cask"),
    ];
    assert.deepEqual(names(orderUpdates(stored)), [
      "cask:alacritty",
      "cask:zed",
      "sparkle:Arc",
      "mas:Bear",
      "mas:Xcode",
    ]);
  });

  test("leaves the stored list as it was", () => {
    const stored = [app("b", "mas"), app("a", "cask")];
    orderUpdates(stored);
    assert.deepEqual(names(stored), ["mas:b", "cask:a"]);
  });
});

describe("widgetRows", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => app(`app${String(i).padStart(2, "0")}`, "cask"));

  test("all of them, with no more row, up to the 12 a widget shows", () => {
    assert.deepEqual(widgetRows([]), { rows: [], more: 0 });
    const { rows, more } = widgetRows(many(MAX_ROWS));
    assert.equal(rows.length, MAX_ROWS);
    assert.equal(more, 0);
  });

  test("past 12, eleven rows and a twelfth that counts the rest", () => {
    const { rows, more } = widgetRows(many(15));
    assert.equal(rows.length, MAX_ROWS - 1);
    assert.equal(more, 4);
    assert.equal(rows.length + more, 15);
    assert.equal(rows.at(-1)?.name, "app10");
  });

  test("the rows that stay are the first in Check Updates' order", () => {
    const stored = [...many(11), app("Arc", "sparkle"), app("Bear", "mas")];
    const { rows, more } = widgetRows(stored);
    assert.equal(more, 2);
    assert.ok(rows.every((r) => r.source === "cask"));
  });
});

describe("isFresh", () => {
  test("a check within the last quarter of an hour", () => {
    assert.equal(isFresh(NOW - 14 * MINUTE, NOW), true);
    assert.equal(isFresh(NOW, NOW), true);
  });

  test("an older one, none at all, or one from a clock set back", () => {
    assert.equal(isFresh(NOW - FRESH_MS, NOW), false);
    assert.equal(isFresh(NOW - 3 * 60 * MINUTE, NOW), false);
    assert.equal(isFresh(undefined, NOW), false);
    assert.equal(isFresh(NOW + MINUTE, NOW), false);
  });
});

describe("checkedLabel", () => {
  test("the time alone for today, the date as well before", () => {
    assert.equal(checkedLabel(NOW - 30 * MINUTE, NOW), "13:35");
    assert.equal(checkedLabel(Date.UTC(2026, 11, 8, 9, 0), NOW), "8 Dec 09:00");
  });
});

describe("sourceTooltip", () => {
  test("the source, and when it was checked once that is known", () => {
    assert.equal(sourceTooltip("cask", "14:05"), "Homebrew · checked 14:05");
    assert.equal(sourceTooltip("sparkle", "7 Dec 22:15"), "Sparkle · checked 7 Dec 22:15");
    assert.equal(sourceTooltip("mas", undefined), "App Store");
  });
});

describe("missingTool and emptyState", () => {
  test("every tool there: up to date, with when", () => {
    assert.equal(missingTool(ALL_TOOLS), undefined);
    assert.deepEqual(emptyState(ALL_TOOLS, "14:05"), { title: "All apps up to date", subtitle: "Checked 14:05" });
  });

  test("no mas: up to date, saying the App Store was skipped", () => {
    const tools = { brew: true, mas: false };
    assert.equal(missingTool(tools), "mas");
    assert.deepEqual(emptyState(tools, "14:05"), {
      title: "All apps up to date",
      subtitle: "Checked 14:05 · App Store skipped without mas",
    });
  });

  test("no Homebrew: its own title, whether mas is there or not", () => {
    for (const mas of [true, false]) {
      const tools = { brew: false, mas };
      assert.equal(missingTool(tools), "brew");
      assert.deepEqual(emptyState(tools, "14:05"), {
        title: "Homebrew not found",
        subtitle: "Checked 14:05 · Sparkle apps only",
      });
    }
  });

  test("never checked: says so, whatever the tools", () => {
    for (const tools of [ALL_TOOLS, { brew: false, mas: false }]) {
      assert.deepEqual(emptyState(tools, undefined), {
        title: "Not checked yet",
        subtitle: "Open App Updates to check your apps",
      });
    }
  });
});

describe("sameStored", () => {
  const list = [app("Arc", "sparkle"), app("zed", "cask")];

  test("the same list and check, read again", () => {
    assert.equal(sameStored({ updates: list, checkedAt: NOW }, { updates: [...list], checkedAt: NOW }), true);
  });

  test("a new check, or the same check with an app upgraded in place", () => {
    assert.equal(sameStored({ updates: list, checkedAt: NOW }, { updates: list, checkedAt: NOW + MINUTE }), false);
    assert.equal(sameStored({ updates: list, checkedAt: NOW }, { updates: list.slice(1), checkedAt: NOW }), false);
  });
});

describe("updateId", () => {
  test("the id Check Updates gives the same row", () => {
    assert.equal(updateId(app("visual-studio-code", "cask")), "cask-visual-studio-code");
  });
  test("two copies of an app get two ids", () => {
    const copy = (appPath: string) => ({ ...app("Kaleidoscope", "sparkle"), appPath });
    assert.notEqual(updateId(copy("/Applications/Kaleidoscope.app")), updateId(copy("/Users/me/Applications/Kaleidoscope.app")));
  });
});

describe("withinBudget", () => {
  test("the value when the work ends first", async () => {
    assert.equal(await withinBudget(Promise.resolve(7), 1000), 7);
  });

  test("undefined when the budget runs out first", async () => {
    const slow = new Promise<number>((resolve) => setTimeout(() => resolve(7), 200));
    assert.equal(await withinBudget(slow, 10), undefined);
  });

  test("the work's own error when it fails first", async () => {
    await assert.rejects(withinBudget(Promise.reject(new Error("brew")), 1000), /brew/);
  });
});

describe("mergeScan", () => {
  const stored = [app("Arc", "sparkle"), app("Bear", "mas"), app("zed", "cask")];

  test("every source answered: their answers alone, by name", () => {
    const merged = mergeScan({ cask: [app("zed", "cask")], sparkle: [], mas: [app("Xcode", "mas")] }, stored);
    assert.deepEqual(names(merged), ["mas:Xcode", "cask:zed"]);
  });

  test("offline: the feeds and the App Store keep their stored rows", () => {
    const merged = mergeScan({ cask: [app("zed", "cask")], sparkle: null, mas: null }, stored);
    assert.deepEqual(names(merged), ["sparkle:Arc", "mas:Bear", "cask:zed"]);
  });

  test("a source with nothing stored and no answer adds nothing", () => {
    assert.deepEqual(mergeScan({ cask: null, sparkle: [], mas: [] }, []), []);
  });
});
