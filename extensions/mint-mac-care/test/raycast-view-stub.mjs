// React, @raycast/api and @raycast/utils as one render of a view needs them, for a test that registers
// `view-render-hook.mjs`: an element is a plain object, each hook holds its first value, and `usePromise` and
// `useCachedPromise` return the state the test put in `scene.reads` and keep the options the view gave them. Raycast's
// components are markers the test reads by identity. Nothing here decides what a view draws.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** What the next render reads, and what it asked for. */
export const scene = {
  /**
   * By hook name ("usePromise", "useCachedPromise"): the state that hook returns; a list gives each call of that hook in
   * one render its own, in the order the view makes them (Mac Status reads three of each).
   */
  reads: {},
  /** By hook name: the view's function, arguments and options from the last render. */
  calls: {},
  /** By hook name: every call of the last render, in order. */
  all: {},
  /** Every `showToast` the view made, its options as given. */
  toasts: [],
  /** The mint-cli path `useMintCLI` resolves, and the version it read. */
  cli: "/opt/homebrew/bin/mint-cli",
  version: undefined,
};

export const Fragment = Symbol("Fragment");
export function jsx(type, props, key) {
  return { type, props: props ?? {}, key };
}
export const jsxs = jsx;

export const useRef = (current) => ({ current });
export const useState = (initial) => [typeof initial === "function" ? initial() : initial, () => {}];
export const useEffect = () => {};
export const useMemo = (make) => make();
export const useCallback = (callback) => callback;

/** A new render: each hook's calls are counted from the first again. */
export function newRender() {
  scene.all = {};
}

function promiseHook(name) {
  return (fn, args, options) => {
    scene.calls[name] = { fn, args, options };
    const calls = (scene.all[name] ??= []);
    calls.push({ fn, args, options });
    const read = scene.reads[name];
    const state = Array.isArray(read) ? read[calls.length - 1] : read;
    return { isLoading: false, revalidate: () => {}, mutate: async () => {}, ...state };
  };
}
export const usePromise = promiseHook("usePromise");
export const useCachedPromise = promiseHook("useCachedPromise");

const marker = (name) => Object.defineProperty(() => null, "name", { value: name });
export const List = Object.assign(marker("List"), {
  Item: Object.assign(marker("List.Item"), {
    Detail: Object.assign(marker("List.Item.Detail"), {
      Metadata: Object.assign(marker("List.Item.Detail.Metadata"), {
        Label: marker("List.Item.Detail.Metadata.Label"),
        Separator: marker("List.Item.Detail.Metadata.Separator"),
        TagList: Object.assign(marker("List.Item.Detail.Metadata.TagList"), {
          Item: marker("List.Item.Detail.Metadata.TagList.Item"),
        }),
      }),
    }),
  }),
  Section: marker("List.Section"),
  EmptyView: marker("List.EmptyView"),
});
export const Detail = marker("Detail");
export const Action = Object.assign(marker("Action"), { ShowInFinder: marker("Action.ShowInFinder") });
export const ActionPanel = Object.assign(marker("ActionPanel"), { Section: marker("ActionPanel.Section") });
const names = new Proxy({}, { get: (_, key) => String(key) });
export const Icon = names;
export const Color = names;
export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
export async function launchCommand() {}
export async function showFailureToast() {}
export const environment = {
  appearance: "dark",
  supportPath: mkdtempSync(join(tmpdir(), "mint-view-support-")),
  entryPointName: undefined,
};
/** Raycast's Cache, in memory per namespace. */
const namespaces = new Map();
export class Cache {
  constructor(options = {}) {
    const name = options.namespace ?? "";
    if (!namespaces.has(name)) namespaces.set(name, new Map());
    this.values = namespaces.get(name);
  }
  get(key) {
    return this.values.get(key);
  }
  set(key, value) {
    this.values.set(key, value);
  }
  remove(key) {
    return this.values.delete(key);
  }
  has(key) {
    return this.values.has(key);
  }
  clear() {
    this.values.clear();
  }
}
export const Keyboard = { Shortcut: { Common: names } };
export const Toast = { Style: { Animated: "animated", Success: "success", Failure: "failure" } };
export async function showToast(options) {
  scene.toasts.push(options);
  return { ...options, hide: () => {} };
}

// The view's own children, as markers (`view-render-hook.mjs` resolves their modules here).
export const AskingMintRow = marker("AskingMintRow");
export const RetryActions = marker("RetryActions");
export const MissingMint = marker("MissingMint");
export const useMintCLI = () => ({
  resolution: { status: "ready", path: scene.cli, version: scene.version },
  recheck: () => {},
});
export const DiskCareToggle = marker("DiskCareToggle");
export const FolderCareActions = marker("FolderCareActions");
export const MemoryCareActions = marker("MemoryCareActions");
export const LockedCareAction = marker("LockedCareAction");
export const PlanWall = marker("PlanWall");
export const usePlanWall = () => ({ held: () => {}, refused: async () => false, keptBack: async () => false });
export const useCareWrite = () => ({ write: async () => {}, busy: false });
export const careTag = (value, on) => ({ tag: { value, color: on ? "green" : "secondary" } });
