import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function areDepsEqual(prevDeps: readonly unknown[] | undefined, nextDeps: readonly unknown[] | undefined): boolean {
  if (!prevDeps || !nextDeps || prevDeps.length !== nextDeps.length) {
    return false;
  }
  return nextDeps.every((dep, index) => Object.is(dep, prevDeps[index]));
}

function runHookWithMockReact() {
  let stateValue: unknown;
  let initialized = false;
  let prevDeps: readonly unknown[] | undefined;
  let pendingEffect: (() => void | (() => void)) | undefined;
  let cleanup: void | (() => void);
  const emitted: unknown[] = [];

  const mockReact = {
    useState: (initial: unknown) => {
      if (!initialized) {
        stateValue = initial;
        initialized = true;
      }
      const setState = (next: unknown) => {
        stateValue = next;
        emitted.push(next);
      };
      return [stateValue, setState];
    },
    useEffect: (effect: () => void | (() => void), deps?: readonly unknown[]) => {
      if (deps === undefined || !areDepsEqual(prevDeps, deps)) {
        pendingEffect = effect;
        prevDeps = deps ? [...deps] : undefined;
      }
    },
  };

  const source = readFileSync(join(__dirname, "../src/lib/use-debounced-value.ts"), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const exports: Record<string, unknown> = {};
  vm.runInNewContext(js, {
    exports,
    require: (id: string) => {
      assert.equal(id, "react");
      return mockReact;
    },
    setTimeout,
    clearTimeout,
  });

  const useDebouncedValue = exports.useDebouncedValue as <T>(value: T, delayMs: number) => T;

  function render(value: string, delayMs: number): string {
    const out = useDebouncedValue(value, delayMs);
    if (pendingEffect) {
      cleanup?.();
      cleanup = pendingEffect();
      pendingEffect = undefined;
    }
    return out;
  }

  return { render, emitted, cleanup: () => cleanup?.() };
}

test("useDebouncedValue coalesces rapid IME empty-string and committed-text updates", async () => {
  const { render, emitted, cleanup } = runHookWithMockReact();
  try {
    assert.equal(render("wei'xin", 40), "wei'xin");
    await new Promise((r) => setTimeout(r, 10));
    render("", 40);
    await new Promise((r) => setTimeout(r, 10));
    render("微信", 40);

    await new Promise((r) => setTimeout(r, 70));
    assert.deepEqual(emitted, ["微信"]);
  } finally {
    cleanup();
  }
});

test("useDebouncedValue skips re-scheduling effect when dependencies are unchanged", async () => {
  const { render, emitted, cleanup } = runHookWithMockReact();
  try {
    assert.equal(render("alpha", 40), "alpha");
    await new Promise((r) => setTimeout(r, 25));
    render("alpha", 40);
    await new Promise((r) => setTimeout(r, 25));
    assert.deepEqual(emitted, ["alpha"]);

    render("beta", 40);
    await new Promise((r) => setTimeout(r, 60));
    assert.deepEqual(emitted, ["alpha", "beta"]);
  } finally {
    cleanup();
  }
});

test("search-bookmarks uses debounced search query for filtering while keeping searchText immediate", () => {
  const source = readFileSync(join(__dirname, "../src/search-bookmarks.tsx"), "utf8");
  assert.match(source, /const debouncedSearch = useDebouncedValue\(searchText,\s*200\)/);
  assert.match(source, /filterBookmarks\(bookmarks,\s*debouncedSearch\)/);
  assert.match(source, /searchText=\{searchText\}/);
});
