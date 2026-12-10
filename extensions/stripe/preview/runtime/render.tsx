/**
 * Renders one entry point (a command or a widget) against the mocks and returns a static HTML page.
 * Loaded by `preview/cli.mjs` through Vite's SSR module loader, with `@raycast/api`, `@raycast/utils` and
 * `@src/lib/stripe-client` aliased to `preview/mocks/*`.
 */
import { Component, act, createElement, useMemo, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import fs from "node:fs";
import path from "node:path";
// Same module instance as the "@raycast/api" alias the extension code imports (Vite keys modules by file path).
import { NavigationContext, NavigationDepth } from "../mocks/raycast-api";
import { installFetchStub, stripeCallLog } from "../mocks/stripe-client";
import { NOW } from "../fixtures/data";
import { resetState, state } from "./state";
import { find, readViews, signature, type TNode } from "./tree";
import { renderPage, actionEntries, flattenList, type PageOptions } from "./html";
import { PREVIEW_PROFILES } from "../fixtures/profiles";

export type RenderOptions = {
  entry: string;
  item?: number;
  actions?: boolean;
  submenu?: string;
  env?: "test" | "live";
  profile?: string;
  search?: string;
  run?: string[];
  confirm?: boolean;
  /** Values submitted by `Action.SubmitForm` instead of the fields' current values. */
  fields?: Record<string, string>;
  width?: number;
  height?: number;
  full?: boolean;
  pushContext?: "root" | "inherit";
  platform?: "macos" | "windows";
  preferences?: Record<string, string>;
};

type Manifest = {
  title: string;
  icon: string;
  commands?: { name: string; title: string; mode: string; preferences?: { name: string; default?: unknown }[] }[];
  widgets?: {
    name: string;
    title: string;
    description?: string;
    preferences?: { name: string; default?: unknown }[];
  }[];
  preferences?: { name: string; default?: unknown }[];
};

export const readManifest = (): Manifest =>
  JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8"));

// ------------------------------------------------------------------ clock

let clockInstalled = false;
/** Pins "now" to the fixtures' reference time so relative dates are reproducible. Time still advances. */
const installClock = () => {
  if (clockInstalled) return;
  clockInstalled = true;
  const RealDate = Date;
  const offset = NOW * 1000 - RealDate.now();
  class PreviewDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...(args as [number]));
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  globalThis.Date = PreviewDate as DateConstructor;
};

// ------------------------------------------------------------------ React plumbing

/** `push` of the mounted navigation root, so `--run` can drive `Action.Push` like Raycast does. */
const navRef: { current?: (el: ReactNode) => void } = {};

class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    state().errors.push(error.stack ?? String(error));
  }
  render() {
    if (this.state.error) return createElement("rc-error", { "data-message": this.state.error.message });
    return this.props.children;
  }
}

const NavigationRoot = ({ children, mode }: { children: ReactNode; mode: "root" | "inherit" }) => {
  const [stack, setStack] = useState<ReactNode[]>([]);
  const value = useMemo(
    () => ({
      push: (el: ReactNode) => setStack((s) => [...s, el]),
      pop: () => setStack((s) => s.slice(0, -1)),
      stack,
      mode,
    }),
    [stack, mode],
  );
  state().navigation.stack = stack;
  navRef.current = value.push;
  return createElement(
    NavigationContext.Provider,
    { value },
    createElement("rc-view", { "data-depth": 0 }, createElement(ErrorBoundary, null, children)),
    mode === "root"
      ? stack.map((el, i) =>
          createElement(
            NavigationDepth.Provider,
            { key: i, value: i + 1 },
            createElement("rc-view", { "data-depth": i + 1 }, createElement(ErrorBoundary, null, el)),
          ),
        )
      : null,
  );
};

// ------------------------------------------------------------------ entry

const seedStorage = (opts: RenderOptions) => {
  const s = state();
  s.localStorage.set("stripe-profiles", JSON.stringify(PREVIEW_PROFILES));
  s.localStorage.set("stripe-active-profile-id", opts.profile ?? PREVIEW_PROFILES[0].id);
  s.localStorage.set("stripe-active-environment", opts.env ?? "live");
};

const seedPreferences = (
  manifest: Manifest,
  kind: "command" | "widget",
  name: string,
  overrides: Record<string, string> = {},
) => {
  const entry =
    kind === "command"
      ? manifest.commands?.find((c) => c.name === name)
      : manifest.widgets?.find((w) => w.name === name);
  const prefs: Record<string, unknown> = {};
  for (const p of [...(manifest.preferences ?? []), ...(entry?.preferences ?? [])]) {
    if (p.default !== undefined) prefs[p.name] = p.default;
  }
  // The default profile's keys come from the extension preferences; mirror the seeded default profile.
  const defaultProfile = PREVIEW_PROFILES.find((p) => p.isDefault);
  if (defaultProfile?.testApiKey) prefs.stripeTestApiKey = defaultProfile.testApiKey;
  if (defaultProfile?.liveApiKey) prefs.stripeLiveApiKey = defaultProfile.liveApiKey;
  Object.assign(prefs, overrides);
  state().preferences = prefs;
};

const resolveEntry = (entry: string) => {
  const m = entry.match(/^(command|widget):(.+)$/);
  if (!m) throw new Error(`Unknown entry "${entry}". Use command:<name> or widget:<name>.`);
  const kind = m[1] as "command" | "widget";
  // A path (containing "/") renders that file, e.g. the harness's own examples; a name follows Raycast's convention.
  const isPath = m[2].includes("/");
  const name = isPath ? path.basename(m[2]).replace(/\.tsx?$/, "") : m[2];
  const file = isPath
    ? path.relative(process.cwd(), path.resolve(m[2]))
    : kind === "command"
      ? `src/${name}.tsx`
      : `src/widgets/${name}.tsx`;
  if (!fs.existsSync(path.resolve(process.cwd(), file))) throw new Error(`${file} does not exist`);
  return { kind, name, file };
};

/** Finds an action by title (or a `Submenu>Title` path) in an action panel slot. */
const findAction = (panel: TNode[], titlePath: string): TNode | undefined => {
  const [head, ...rest] = titlePath.split(">").map((t) => t.trim());
  const entries = actionEntries(panel).flatMap((section) => section.items);
  const hit = entries.find((a) => a.title.toLowerCase() === head.toLowerCase());
  if (!hit) return undefined;
  if (rest.length === 0) return hit.node;
  return findAction([{ type: "ActionPanel", props: {}, children: hit.node.children, slots: {} }], rest.join(">"));
};

export const renderEntry = async (opts: RenderOptions) => {
  // Raycast runs on macOS or Windows; the container is Linux. Code that branches on process.platform (at import time
  // or while rendering) sees the emulated platform until the page is built.
  const realPlatform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const originalError = console.error;
  const originalWarn = console.warn;
  Object.defineProperty(process, "platform", {
    value: opts.platform === "windows" ? "win32" : "darwin",
    configurable: true,
  });
  try {
    return await renderInner(opts);
  } finally {
    Object.defineProperty(process, "platform", realPlatform);
    console.error = originalError;
    console.warn = originalWarn;
  }
};

const renderInner = async (opts: RenderOptions) => {
  const manifest = readManifest();
  const { kind, name, file } = resolveEntry(opts.entry);
  resetState();
  stripeCallLog.length = 0;
  const s = state();
  s.commandName = name;
  s.entryKind = kind;
  s.confirmAnswer = !!opts.confirm;
  seedStorage(opts);
  seedPreferences(manifest, kind, name, opts.preferences);
  installFetchStub();
  installClock();

  console.error = (...args: unknown[]) => void s.logs.push(`error: ${args.map(String).join(" ")}`.slice(0, 600));
  console.warn = (...args: unknown[]) => void s.logs.push(`warn: ${args.map(String).join(" ")}`.slice(0, 600));

  const mod = (await import(/* @vite-ignore */ `/${file}`)) as { default: unknown };
  const EntryComponent = mod.default as (props: object) => ReactNode;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  const launchProps =
    kind === "command"
      ? { arguments: {}, launchType: "userInitiated", launchContext: undefined, fallbackText: undefined }
      : { launchType: "background" };

  const settle = async (maxMs = 4000) => {
    let last = "";
    let stable = 0;
    const start = performance.now();
    while (performance.now() - start < maxMs) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 15));
      });
      let sig: string;
      try {
        sig = `${s.pending}|${signature(readViews(container).flat())}|${s.toasts.length}`;
      } catch {
        sig = `${s.pending}|${container.innerHTML.length}`;
      }
      if (s.pending === 0 && sig === last) {
        if (++stable >= 3) return;
      } else stable = 0;
      last = sig;
    }
    s.logs.push(`warn: rendering did not settle within ${maxMs}ms (${s.pending} pending promises)`);
  };

  await act(async () => {
    root.render(
      createElement(NavigationRoot, {
        mode: opts.pushContext ?? "root",
        children: createElement(EntryComponent, launchProps),
      }),
    );
  });
  await settle();

  const topView = () => {
    const views = readViews(container);
    return views[views.length - 1] ?? [];
  };

  if (opts.search !== undefined) {
    const list = find(topView(), (n) => n.type === "List" || n.type === "Grid");
    const onSearch = list?.props.onSearchTextChange as ((t: string) => void) | undefined;
    if (onSearch) await act(async () => onSearch(opts.search!));
    await settle();
  }

  for (const step of opts.run ?? []) {
    const view = topView();
    const viewNode = view.find((n) => ["List", "Grid", "Detail", "Form"].includes(n.type)) ?? view[0];
    let panel: TNode[] = [];
    if (viewNode?.type === "List" || viewNode?.type === "Grid") {
      const { items, emptyView } = flattenList(viewNode, opts.search);
      const selected = items[Math.min(opts.item ?? 0, items.length - 1)];
      panel =
        selected?.slots.actions ??
        (items.length === 0 ? emptyView?.slots.actions : undefined) ??
        viewNode.slots.actions ??
        [];
    } else if (viewNode) {
      panel = viewNode.slots.actions ?? [];
    }
    const action = findAction(panel, step);
    if (!action) {
      s.errors.push(`--run: no action titled "${step}" in the selected item's action panel`);
      continue;
    }
    const p = action.props as Record<string, (...a: unknown[]) => unknown> & {
      target?: ReactNode;
      url?: string;
      content?: unknown;
    };
    await act(async () => {
      switch (action.type) {
        case "Action.Push":
          navRef.current?.(p.target);
          await p.onPush?.();
          break;
        case "Action.OpenInBrowser":
          s.opened.push(String(p.url));
          await p.onOpen?.(p.url);
          break;
        case "Action.CopyToClipboard":
          s.clipboard.push(String(p.content));
          await p.onCopy?.(p.content);
          break;
        case "Action.SubmitForm": {
          const form = viewNode;
          const values: Record<string, unknown> = {};
          const collect = (nodes: TNode[]) =>
            nodes.forEach((n) => {
              if (n.type.startsWith("Form.") && typeof n.props.id === "string")
                values[n.props.id] = n.props.value ?? n.props.defaultValue ?? "";
              collect(n.children);
            });
          if (form) collect(form.children);
          for (const [id, value] of Object.entries(opts.fields ?? {}))
            values[id] = value === "true" ? true : value === "false" ? false : value;
          await p.onSubmit?.(values);
          break;
        }
        default:
          await p.onAction?.();
      }
    });
    await settle();
  }

  const views = readViews(container);
  const errorEl = container.querySelector("rc-error");
  const page: PageOptions = {
    kind,
    name,
    entry: opts.entry,
    title:
      (kind === "command"
        ? manifest.commands?.find((c) => c.name === name)?.title
        : manifest.widgets?.find((w) => w.name === name)?.title) ?? name,
    extensionTitle: manifest.title,
    extensionIcon: manifest.icon,
    views,
    item: opts.item ?? 0,
    showActions: !!opts.actions || !!opts.submenu,
    submenu: opts.submenu,
    search: opts.search,
    width: opts.width,
    height: opts.height,
    full: !!opts.full,
    error: errorEl ? (errorEl.getAttribute("data-message") ?? "Error") : undefined,
    flags: describeFlags(opts),
    harness: state(),
    stripeCalls: [...stripeCallLog],
  };
  const html = renderPage(page);

  await act(async () => root.unmount());
  container.remove();
  return { html, errors: [...s.errors], logs: [...s.logs] };
};

const describeFlags = (opts: RenderOptions) =>
  [
    `env=${opts.env ?? "live"}`,
    `platform=${opts.platform ?? "macos"}`,
    `profile=${opts.profile ?? PREVIEW_PROFILES[0].id}`,
    opts.item ? `item=${opts.item}` : "",
    opts.search !== undefined ? `search="${opts.search}"` : "",
    ...(opts.run ?? []).map((r) => `run="${r}"`),
    opts.confirm ? "confirm" : "",
  ]
    .filter(Boolean)
    .join(" · ");
