/**
 * Draws the serialized component tree as a static HTML page that resembles Raycast's dark theme.
 *
 * Commands render in a 750×475 launcher window (search bar, list/detail/form, action bar); widgets render as
 * root-search cards. Every page carries the "not rendered by Raycast" footer.
 */
import { escapeHtml, lucideSvg, renderIcon, resolveColor } from "./icons";
import { renderMarkdown } from "./markdown";
import type { HarnessState } from "./state";
import type { StripeCall } from "../mocks/stripe-client";
import type { TNode } from "./tree";

export type PageOptions = {
  kind: "command" | "widget";
  name: string;
  entry: string;
  title: string;
  extensionTitle: string;
  extensionIcon: string;
  views: TNode[][];
  item: number;
  showActions: boolean;
  submenu?: string;
  search?: string;
  width?: number;
  height?: number;
  full: boolean;
  error?: string;
  flags: string;
  harness: HarnessState;
  stripeCalls: StripeCall[];
};

const e = escapeHtml;
const SECONDARY = "rgba(255,255,255,0.55)";

// ------------------------------------------------------------------ text, shortcuts, accessories

const textValue = (t: unknown): { value: string; color?: string } => {
  if (t === undefined || t === null) return { value: "" };
  if (typeof t === "string" || typeof t === "number") return { value: String(t) };
  if (t instanceof Date) return { value: t.toLocaleDateString("en-US") };
  if (typeof t === "object" && "value" in (t as object)) {
    const v = t as { value: unknown; color?: unknown };
    const inner = textValue(v.value);
    return { value: inner.value, color: resolveColor(v.color) ?? inner.color };
  }
  return { value: String(t) };
};

const KEY_GLYPHS: Record<string, string> = {
  return: "↵",
  enter: "⌅",
  delete: "⌫",
  backspace: "⌫",
  deleteForward: "⌦",
  arrowUp: "↑",
  arrowDown: "↓",
  arrowLeft: "←",
  arrowRight: "→",
  tab: "⇥",
  escape: "⎋",
  space: "Space",
  pageUp: "⇞",
  pageDown: "⇟",
  home: "↖",
  end: "↘",
};
const MOD_ORDER = ["ctrl", "opt", "alt", "shift", "cmd", "windows"];
const MOD_GLYPHS: Record<string, string> = { ctrl: "⌃", opt: "⌥", alt: "⌥", shift: "⇧", cmd: "⌘", windows: "⊞" };

export const shortcutKeys = (shortcut: unknown): string[] => {
  if (!shortcut || typeof shortcut !== "object") return [];
  let s = shortcut as { modifiers?: string[]; key?: string; macOS?: unknown };
  if (s.macOS) s = s.macOS as typeof s;
  if (!s.key) return [];
  const mods = [...(s.modifiers ?? [])]
    .sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b))
    .map((m) => MOD_GLYPHS[m] ?? m);
  return [...mods, KEY_GLYPHS[s.key] ?? s.key.toUpperCase()];
};
const kbd = (keys: string[]) => keys.map((k) => `<kbd>${e(k)}</kbd>`).join("");

const relativeDate = (d: Date): string => {
  const diff = (Date.now() - d.getTime()) / 1000;
  const abs = Math.abs(diff);
  const units: [number, string][] = [
    [365 * 86400, "y"],
    [30 * 86400, "mo"],
    [7 * 86400, "w"],
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
  ];
  if (abs < 60) return "now";
  for (const [secs, label] of units) {
    if (abs >= secs) {
      const n = Math.floor(abs / secs);
      return diff >= 0 ? `${n}${label}` : `in ${n}${label}`;
    }
  }
  return "now";
};

const toDate = (v: unknown): Date | undefined => {
  if (v instanceof Date) return v;
  if (typeof v === "number" || typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }
  return undefined;
};

const renderAccessory = (acc: Record<string, unknown>): string => {
  const parts: string[] = [];
  if (acc.tag !== undefined && acc.tag !== null) {
    const tag = acc.tag as unknown;
    const raw = typeof tag === "object" && tag && "value" in tag ? (tag as { value: unknown }).value : tag;
    const color =
      typeof tag === "object" && tag && "color" in tag ? resolveColor((tag as { color: unknown }).color) : undefined;
    const label = raw instanceof Date ? relativeDate(raw) : String(raw ?? "");
    const c = color ?? "rgba(255,255,255,0.75)";
    parts.push(
      `<span class="tag" style="color:${c};background:color-mix(in srgb, ${c} 16%, transparent)">${e(label)}</span>`,
    );
  }
  if (acc.date !== undefined && acc.date !== null) {
    const raw = acc.date as unknown;
    const d = toDate(typeof raw === "object" && raw && "value" in raw ? (raw as { value: unknown }).value : raw);
    const color =
      typeof raw === "object" && raw && "color" in raw ? resolveColor((raw as { color: unknown }).color) : undefined;
    if (d) parts.push(`<span class="acc-text" style="color:${color ?? SECONDARY}">${e(relativeDate(d))}</span>`);
  }
  if (acc.icon) parts.unshift(renderIcon(acc.icon, 16, SECONDARY));
  if (acc.text !== undefined && acc.text !== null) {
    const t = textValue(acc.text);
    parts.push(`<span class="acc-text" style="color:${t.color ?? SECONDARY}">${e(t.value)}</span>`);
  }
  return `<span class="acc">${parts.join("")}</span>`;
};

// ------------------------------------------------------------------ actions

const ACTION_DEFAULTS: Record<string, { title?: string; icon?: string }> = {
  "Action.OpenInBrowser": { title: "Open in Browser", icon: "globe-16" },
  "Action.CopyToClipboard": { title: "Copy to Clipboard", icon: "copy-clipboard-16" },
  "Action.Paste": { title: "Paste", icon: "clipboard-16" },
  "Action.SubmitForm": { title: "Submit Form", icon: "checkmark-16" },
  "Action.Push": { icon: "app-window-16" },
  "Action.Open": { icon: "arrow-ne-16" },
  "Action.OpenWith": { title: "Open With", icon: "arrow-ne-16" },
  "Action.ShowInFinder": { title: "Show in Finder", icon: "finder-16" },
  "Action.Trash": { title: "Move to Trash", icon: "trash-16" },
  "Action.CreateQuicklink": { title: "Create Quicklink", icon: "link-16" },
  "Action.CreateSnippet": { title: "Create Snippet", icon: "text-16" },
  "Action.ToggleQuickLook": { title: "Quick Look", icon: "eye-16" },
  "Action.PickDate": { icon: "calendar-16" },
  Action: {},
};

export type ActionEntry = {
  title: string;
  icon?: unknown;
  shortcut: string[];
  destructive: boolean;
  submenu: boolean;
  node: TNode;
};

/** Sections of an action panel, in order, with Raycast's implicit ↵ / ⌘↵ on the first two actions. */
export const actionEntries = (panel: TNode[] | undefined, form = false): { title?: string; items: ActionEntry[] }[] => {
  const sections: { title?: string; items: ActionEntry[] }[] = [];
  let current: { title?: string; items: ActionEntry[] } | undefined;
  const entry = (n: TNode): ActionEntry | undefined => {
    if (n.type === "ActionPanel.Submenu") {
      return {
        title: String(n.props.title ?? ""),
        icon: n.props.icon,
        shortcut: shortcutKeys(n.props.shortcut),
        destructive: false,
        submenu: true,
        node: n,
      };
    }
    if (!(n.type in ACTION_DEFAULTS)) return undefined;
    const def = ACTION_DEFAULTS[n.type];
    return {
      title: String(n.props.title ?? def.title ?? ""),
      icon: n.props.icon ?? def.icon,
      shortcut: shortcutKeys(n.props.shortcut),
      destructive: n.props.style === "destructive",
      submenu: false,
      node: n,
    };
  };
  const visit = (nodes: TNode[]) => {
    for (const n of nodes) {
      if (n.type === "ActionPanel") {
        visit(n.children);
      } else if (n.type === "ActionPanel.Section") {
        current = { title: n.props.title as string | undefined, items: [] };
        sections.push(current);
        visit(n.children);
        current = undefined;
      } else {
        const a = entry(n);
        if (!a) continue;
        if (!current) {
          current = { items: [] };
          sections.push(current);
        }
        current.items.push(a);
      }
    }
  };
  visit(panel ?? []);
  const flat = sections.flatMap((s) => s.items);
  const implicit = form
    ? [
        ["⌘", "↵"],
        ["⌘", "⇧", "↵"],
      ]
    : [["↵"], ["⌘", "↵"]];
  // Raycast binds the first two actions to ↵ and ⌘↵ (⌘↵ / ⌘⇧↵ in forms) and shows those keys for them.
  flat.slice(0, 2).forEach((a, i) => {
    a.shortcut = implicit[i];
  });
  return sections.filter((s) => s.items.length > 0);
};

const renderActionPanel = (panel: TNode[] | undefined, submenu: string | undefined, form: boolean): string => {
  let sections = actionEntries(panel, form);
  let heading = "";
  if (submenu) {
    const path = submenu.split(">").map((t) => t.trim().toLowerCase());
    for (const step of path) {
      const hit = sections.flatMap((s) => s.items).find((a) => a.title.toLowerCase() === step && a.submenu);
      if (!hit) {
        sections = [];
        break;
      }
      heading = hit.title;
      sections = actionEntries([{ type: "ActionPanel", props: {}, children: hit.node.children, slots: {} }]).map(
        (s) => ({
          ...s,
          items: s.items.map((a, i) => ({
            ...a,
            shortcut: shortcutKeys(a.node.props.shortcut),
            title: a.title,
            icon: a.icon,
            _i: i,
          })),
        }),
      );
    }
  }
  let first = true;
  const body = sections
    .map((s, si) => {
      const rows = s.items
        .map((a) => {
          const cls = `ap-row${first ? " selected" : ""}${a.destructive ? " destructive" : ""}`;
          first = false;
          return `<div class="${cls}"><span class="ap-icon">${renderIcon(a.icon, 16, a.destructive ? "#FF6363" : "rgba(255,255,255,0.8)")}</span><span class="ap-title">${e(a.title)}</span><span class="ap-keys">${kbd(a.shortcut)}${a.submenu ? `<span class="chev">${lucideSvg("chevron-right", 14, SECONDARY)}</span>` : ""}</span></div>`;
        })
        .join("");
      return `${si > 0 ? '<div class="ap-sep"></div>' : ""}${s.title ? `<div class="ap-section">${e(s.title)}</div>` : ""}${rows}`;
    })
    .join("");
  return `<div class="action-panel">${heading ? `<div class="ap-heading">${e(heading)}</div>` : ""}${body || '<div class="ap-empty">No actions</div>'}<div class="ap-search">Search for actions…</div></div>`;
};

// ------------------------------------------------------------------ list

export const flattenList = (list: TNode, search?: string) => {
  const sections: { title?: string; subtitle?: string; items: TNode[] }[] = [];
  let loose: { items: TNode[] } | undefined;
  let emptyView: TNode | undefined;
  const isItem = (t: string) => t === "List.Item" || t === "Grid.Item";
  for (const child of list.children) {
    if (child.type === "List.Section" || child.type === "Grid.Section") {
      loose = undefined;
      sections.push({
        title: child.props.title as string | undefined,
        subtitle: child.props.subtitle as string | undefined,
        items: child.children.filter((c) => isItem(c.type)),
      });
    } else if (isItem(child.type)) {
      if (!loose) {
        loose = { items: [] };
        sections.push(loose);
      }
      loose.items.push(child);
    } else if (child.type === "List.EmptyView") {
      emptyView = child;
    }
  }
  const builtInFilter = search && !list.props.onSearchTextChange && list.props.filtering !== false;
  if (builtInFilter) {
    const q = search.toLowerCase();
    for (const s of sections) {
      s.items = s.items.filter((it) =>
        [
          textValue(it.props.title).value,
          textValue(it.props.subtitle).value,
          ...((it.props.keywords as string[]) ?? []),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q),
      );
    }
  }
  const visible = sections.filter((s) => s.items.length > 0);
  return { sections: visible, items: visible.flatMap((s) => s.items), emptyView };
};

const renderMetadata = (metadata: TNode | undefined, stacked: boolean): string => {
  if (!metadata) return "";
  const rows = metadata.children
    .map((n) => {
      if (n.type === "Metadata.Separator") return '<div class="md-sep"></div>';
      const title = e(n.props.title ?? "");
      if (n.type === "Metadata.Label") {
        const t = textValue(n.props.text);
        const icon = n.props.icon ? renderIcon(n.props.icon, 15, "rgba(255,255,255,0.8)") : "";
        const value = `<span class="meta-value" style="${t.color ? `color:${t.color}` : ""}">${icon}${e(t.value)}</span>`;
        return `<div class="meta-row${stacked ? " stacked" : ""}${!t.value && !icon ? " meta-heading" : ""}"><span class="meta-title">${title}</span>${t.value || icon ? value : ""}</div>`;
      }
      if (n.type === "Metadata.Link") {
        return `<div class="meta-row${stacked ? " stacked" : ""}"><span class="meta-title">${title}</span><span class="meta-value meta-link">${e(n.props.text ?? n.props.target)}</span></div>`;
      }
      if (n.type === "Metadata.TagList") {
        const tags = n.children
          .map((tg) => {
            const c = resolveColor(tg.props.color) ?? "rgba(255,255,255,0.75)";
            return `<span class="tag" style="color:${c};background:color-mix(in srgb, ${c} 16%, transparent)">${tg.props.icon ? renderIcon(tg.props.icon, 12, c) : ""}${e(tg.props.text ?? "")}</span>`;
          })
          .join("");
        return `<div class="meta-row${stacked ? " stacked" : ""}"><span class="meta-title">${title}</span><span class="meta-value tags">${tags}</span></div>`;
      }
      return "";
    })
    .join("");
  return `<div class="metadata">${rows}</div>`;
};

const renderItemDetail = (detail: TNode | undefined): string => {
  if (!detail) return '<div class="detail-pane"></div>';
  const md = typeof detail.props.markdown === "string" ? detail.props.markdown : "";
  const metadata = detail.slots.metadata?.find((n) => n.type === "Metadata");
  return `<div class="detail-pane">${md ? `<div class="markdown">${renderMarkdown(md)}</div>` : ""}${metadata ? `${md ? '<div class="md-sep wide"></div>' : ""}${renderMetadata(metadata, false)}` : ""}${detail.props.isLoading ? '<div class="pane-loading">Loading…</div>' : ""}</div>`;
};

const renderEmptyView = (view: TNode | undefined, fallbackIcon: string): string => {
  const title = view?.props.title ?? "No Results";
  const description = view?.props.description as string | undefined;
  const icon = view?.props.icon
    ? renderIcon(view.props.icon, 52, "rgba(255,255,255,0.45)")
    : renderIcon(fallbackIcon, 52);
  return `<div class="empty-view">${icon}<div class="empty-title">${e(title)}</div>${description ? `<div class="empty-desc">${e(description)}</div>` : ""}</div>`;
};

const renderList = (
  list: TNode,
  page: PageOptions,
): { body: string; panel?: TNode[]; searchBar: string; loading: boolean; navTitle?: string } => {
  const { sections, items, emptyView } = flattenList(list, page.search);
  const selectedIndex = Math.min(Math.max(page.item, 0), Math.max(items.length - 1, 0));
  const selected = items[selectedIndex];
  const showingDetail = !!list.props.isShowingDetail && items.length > 0;
  let index = 0;
  const isGrid = list.type === "Grid";
  const rows = sections
    .map((s) => {
      const header =
        s.title || s.subtitle
          ? `<div class="section-header">${e(s.title ?? "")}${s.subtitle ? `<span class="section-sub">${e(s.subtitle)}</span>` : ""}</div>`
          : "";
      const body = s.items
        .map((it) => {
          const isSel = index++ === selectedIndex;
          const title = textValue(it.props.title);
          const subtitle = textValue(it.props.subtitle);
          const accessories = ((it.props.accessories as Record<string, unknown>[]) ?? [])
            .filter(Boolean)
            .map(renderAccessory)
            .join("");
          if (isGrid) {
            return `<div class="grid-cell${isSel ? " selected" : ""}"><div class="grid-content">${renderIcon(it.props.content, 64)}</div><div class="grid-title">${e(title.value)}</div></div>`;
          }
          return `<div class="row${isSel ? " selected" : ""}" ${isSel ? 'id="selected"' : ""}>${it.props.icon ? `<span class="row-icon">${renderIcon(it.props.icon, 18)}</span>` : ""}<span class="row-title" style="${title.color ? `color:${title.color}` : ""}">${e(title.value)}</span>${subtitle.value ? `<span class="row-sub" style="${subtitle.color ? `color:${subtitle.color}` : ""}">${e(subtitle.value)}</span>` : ""}<span class="row-acc">${accessories}</span></div>`;
        })
        .join("");
      return `${header}${isGrid ? `<div class="grid">${body}</div>` : body}`;
    })
    .join("");

  const loading = !!list.props.isLoading;
  const pagination = list.props.pagination as { hasMore?: boolean } | undefined;
  const more = pagination?.hasMore ? '<div class="more">More items load on scroll (pagination.hasMore)</div>' : "";
  let body: string;
  if (items.length === 0) {
    body = loading && !emptyView ? '<div class="list-pane"></div>' : renderEmptyView(emptyView, page.extensionIcon);
  } else if (showingDetail) {
    body = `<div class="split"><div class="list-pane narrow">${rows}${more}</div>${renderItemDetail(selected?.slots.detail?.find((n) => n.type === "List.Item.Detail"))}</div>`;
  } else {
    body = `<div class="list-pane">${rows}${more}</div>`;
  }

  const accessory = list.slots.searchBarAccessory?.find((n) => n.type === "List.Dropdown");
  let dropdown = "";
  if (accessory) {
    const options: TNode[] = [];
    const collect = (nodes: TNode[]) =>
      nodes.forEach((n) => (n.type === "List.Dropdown.Item" ? options.push(n) : collect(n.children)));
    collect(accessory.children);
    const value = accessory.props.value ?? accessory.props.defaultValue;
    const current = options.find((o) => o.props.value === value) ?? options[0];
    dropdown = `<div class="dropdown">${current?.props.icon ? renderIcon(current.props.icon, 14) : ""}<span>${e(current?.props.title ?? accessory.props.placeholder ?? "")}</span>${lucideSvg("chevron-down", 14, SECONDARY)}</div>`;
  }
  const searchText = page.search ?? (list.props.searchText as string | undefined) ?? "";
  const searchBar = `<input class="search" ${searchText ? `value="${e(searchText)}"` : ""} placeholder="${e(list.props.searchBarPlaceholder ?? "Search…")}" readonly>${dropdown}`;
  const panel =
    selected?.slots.actions ?? (items.length === 0 ? emptyView?.slots.actions : undefined) ?? list.slots.actions;
  return { body, panel, searchBar, loading, navTitle: list.props.navigationTitle as string | undefined };
};

// ------------------------------------------------------------------ detail & form

const renderDetail = (detail: TNode) => {
  const md = typeof detail.props.markdown === "string" ? detail.props.markdown : "";
  const metadata = detail.slots.metadata?.find((n) => n.type === "Metadata");
  return `<div class="split"><div class="markdown full">${renderMarkdown(md)}</div>${metadata ? `<div class="detail-side">${renderMetadata(metadata, true)}</div>` : ""}</div>`;
};

const renderForm = (form: TNode) => {
  const fields: string[] = [];
  const visit = (nodes: TNode[]) =>
    nodes.forEach((n) => {
      const p = n.props as Record<string, unknown>;
      const label = `<label class="f-label">${e(p.title ?? "")}</label>`;
      const value = p.value ?? p.defaultValue;
      const error = p.error ? `<div class="f-error">${e(p.error)}</div>` : "";
      const info = p.info ? `<span class="f-info">${lucideSvg("info", 13, SECONDARY)}</span>` : "";
      switch (n.type) {
        case "Form.TextField":
        case "Form.PasswordField": {
          const shown =
            n.type === "Form.PasswordField" && value ? "•".repeat(Math.min(String(value).length, 24)) : value;
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input${p.error ? " invalid" : ""}">${shown ? e(shown) : `<span class="ph">${e(p.placeholder ?? "")}</span>`}</div>${error}</div>${info}</div>`,
          );
          break;
        }
        case "Form.TextArea":
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input f-area${p.error ? " invalid" : ""}">${value ? e(value) : `<span class="ph">${e(p.placeholder ?? "")}</span>`}</div>${error}</div>${info}</div>`,
          );
          break;
        case "Form.Checkbox":
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><span class="f-check${value ? " on" : ""}">${value ? lucideSvg("check", 12, "#fff") : ""}</span><span class="f-check-label">${e(p.label ?? "")}</span>${error}</div>${info}</div>`,
          );
          break;
        case "Form.Dropdown": {
          const opts: TNode[] = [];
          const collect = (ns: TNode[]) =>
            ns.forEach((o) => (o.type === "Form.Dropdown.Item" ? opts.push(o) : collect(o.children)));
          collect(n.children);
          const cur = opts.find((o) => o.props.value === value) ?? opts[0];
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input f-select">${cur?.props.icon ? renderIcon(cur.props.icon, 14) : ""}<span>${e(cur?.props.title ?? p.placeholder ?? "")}</span>${lucideSvg("chevrons-up-down", 14, SECONDARY)}</div>${error}</div>${info}</div>`,
          );
          break;
        }
        case "Form.DatePicker": {
          const d = toDate(value);
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input">${d ? e(d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })) : '<span class="ph">No date</span>'}</div>${error}</div>${info}</div>`,
          );
          break;
        }
        case "Form.TagPicker": {
          const vals = (value as string[]) ?? [];
          const tags = n.children
            .filter((t) => vals.includes(t.props.value as string))
            .map((t) => `<span class="tag">${e(t.props.title)}</span>`);
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input">${tags.join("") || `<span class="ph">${e(p.placeholder ?? "")}</span>`}</div>${error}</div>${info}</div>`,
          );
          break;
        }
        case "Form.FilePicker":
          fields.push(
            `<div class="f-row">${label}<div class="f-control"><div class="f-input"><span class="ph">Select Files…</span></div>${error}</div></div>`,
          );
          break;
        case "Form.Separator":
          fields.push('<div class="f-sep"></div>');
          break;
        case "Form.Description":
          fields.push(
            `<div class="f-row">${p.title ? label : '<span class="f-label"></span>'}<div class="f-control f-desc">${e(p.text ?? "")}</div></div>`,
          );
          break;
        default:
          visit(n.children);
      }
    });
  visit(form.children);
  return `<div class="form">${fields.join("")}</div>`;
};

// ------------------------------------------------------------------ widgets

const ringSvg = (fraction: number | undefined, color: string, size: number, stroke: number, inner = "") => {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction ?? 0));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="${stroke}"/>${fraction === undefined ? "" : `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`}${inner}</svg>`;
};

const sparkline = (item: TNode, width: number, height: number) => {
  const raw = (item.props.points as unknown[]) ?? [];
  const pts = raw
    .map((p, i) =>
      typeof p === "object" && p !== null && "time" in p
        ? {
            x: toDate((p as { time: unknown }).time)?.getTime() ?? i,
            y: (p as unknown as { value: number | null }).value,
          }
        : { x: i, y: p as number | null },
    )
    .filter((p) => p.y === null || Number.isFinite(p.y))
    .slice(-120);
  const color = resolveColor(item.props.color) ?? SECONDARY;
  if (pts.filter((p) => p.y !== null).length < 2) return `<svg width="${width}" height="${height}"></svg>`;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y).filter((y): y is number => y !== null);
  const ref = item.props.referenceLine as number | undefined;
  const minX = toDate(item.props.start)?.getTime() ?? Math.min(...xs);
  const maxX = toDate(item.props.end)?.getTime() ?? Math.max(...xs);
  const minY = (item.props.min as number | undefined) ?? Math.min(...ys, ...(ref !== undefined ? [ref] : []));
  const maxY = (item.props.max as number | undefined) ?? Math.max(...ys, ...(ref !== undefined ? [ref] : []));
  const sx = (x: number) => (maxX === minX ? 0 : ((x - minX) / (maxX - minX)) * (width - 4) + 2);
  const sy = (y: number) =>
    maxY === minY
      ? height / 2
      : height - 3 - ((Math.min(Math.max(y, minY), maxY) - minY) / (maxY - minY)) * (height - 6);
  let d = "";
  let pen = false;
  for (const p of pts) {
    if (p.y === null) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
    pen = true;
  }
  const refLine =
    ref !== undefined
      ? `<line x1="0" x2="${width}" y1="${sy(ref)}" y2="${sy(ref)}" stroke="rgba(255,255,255,0.35)" stroke-dasharray="3 3"/>`
      : "";
  return `<svg width="${width}" height="${height}">${refLine}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
};

const widgetAccessories = (accs: unknown) =>
  ((accs as Record<string, unknown>[]) ?? [])
    .map((a) => {
      const t = textValue(a.text);
      return `<span class="w-acc">${a.icon ? renderIcon(a.icon, 12, SECONDARY) : ""}<span style="color:${t.color ?? SECONDARY}">${e(t.value)}</span></span>`;
    })
    .join("");

const perPage = (width: number, min: number) => Math.max(1, Math.min(4, Math.floor(width / min)));

const pageDots = (total: number, per: number) => {
  const pages = Math.min(4, Math.ceil(total / per));
  if (pages <= 1) return "";
  return `<div class="w-dots">${Array.from({ length: pages }, (_, i) => `<span class="${i === 0 ? "on" : ""}"></span>`).join("")}</div>`;
};

const renderWidget = (root: TNode, page: PageOptions, cardWidth: number): { body: string; panel?: TNode[] } => {
  const items = root.children.filter((c) => c.type.endsWith(".Item"));
  const emptyState = root.children.find((c) => c.type === "Widget.EmptyState");
  const innerWidth = cardWidth - 28;
  const empty = () =>
    `<div class="w-empty"><div class="w-empty-title">${e(emptyState?.props.title ?? page.title)}</div><div class="w-empty-sub">${e(emptyState ? (emptyState.props.subtitle ?? "") : "Nothing here yet")}</div></div>`;
  const selected = items[Math.min(page.item, Math.max(items.length - 1, 0))];
  const panel = (selected?.props.actions ? selected.slots.actions : undefined) ?? root.slots.actions;
  const sel = (it: TNode) => (page.showActions && it === selected && selected.props.actions ? " w-selected" : "");

  if (root.props.isLoading && items.length === 0 && root.type !== "Widget.Status" && root.type !== "Widget.Timer") {
    return { body: '<div class="w-skeleton"><span></span><span></span><span></span></div>', panel };
  }

  switch (root.type) {
    case "Widget.Stats": {
      if (items.length === 0) return { body: empty(), panel };
      const shown = items.slice(0, 4);
      const palette = ["#FF6363", "#59D499", "#56C2FF", "#C98BFF"];
      const ringItems = shown.filter((i) => i.props.fraction !== undefined);
      const rings = ringItems.length
        ? `<svg class="w-rings" width="84" height="84" viewBox="0 0 84 84">${ringItems
            .slice(0, 4)
            .map((it, i) => {
              const size = 84 - i * 18;
              const color = resolveColor(it.props.color) ?? palette[i];
              return `<g transform="translate(${i * 9},${i * 9})">${ringSvg(it.props.fraction as number, color, size, 7).replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
            })
            .join("")}</svg>`
        : "";
      const cells = shown
        .map((it) => {
          const ri = ringItems.indexOf(it);
          const dot =
            ri >= 0 && ringItems.length > 1
              ? `<span class="w-dot" style="background:${resolveColor(it.props.color) ?? palette[ri]}"></span>`
              : "";
          return `<div class="w-stat${sel(it)}"><div class="w-stat-value">${e(it.props.value)}${dot}${it.props.isStale ? lucideSvg("clock", 12, SECONDARY) : ""}</div><div class="w-stat-title">${e(it.props.title)}</div></div>`;
        })
        .join("");
      return {
        body: `<div class="w-stats">${rings}<div class="w-stat-grid" style="grid-template-columns:repeat(${Math.max(1, Math.min(4, Math.floor((innerWidth - (rings ? 98 : 0)) / 110)))},1fr)">${cells}</div></div>${pageDots(items.length, 4)}`,
        panel,
      };
    }
    case "Widget.Charts": {
      if (items.length === 0) return { body: empty(), panel };
      const per = perPage(innerWidth, 160);
      const w = Math.floor((innerWidth - (per - 1) * 12) / per);
      const charts = items
        .slice(0, per)
        .map(
          (it) =>
            `<div class="w-chart${sel(it)}" style="width:${w}px"><div class="w-chart-head"><span class="w-chart-title">${e(it.props.title)}</span><span class="w-chart-acc">${widgetAccessories(it.props.accessories)}</span></div>${sparkline(it, w, 54)}</div>`,
        )
        .join("");
      return { body: `<div class="w-charts">${charts}</div>${pageDots(items.length, per)}`, panel };
    }
    case "Widget.Gauges": {
      if (items.length === 0) return { body: empty(), panel };
      const dial = root.props.variant === "dial";
      const per = perPage(innerWidth, dial ? 100 : 160);
      const gauges = items
        .slice(0, per)
        .map((it) => {
          const color = resolveColor(it.props.color) ?? "rgba(255,255,255,0.92)";
          const fraction = it.props.fraction as number | undefined;
          const value =
            (it.props.value as string | undefined) ?? (fraction !== undefined ? `${Math.round(fraction * 100)}%` : "–");
          const stale = it.props.isStale ? " stale" : "";
          if (dial) {
            const ticks = Array.from({ length: 21 }, (_, i) => {
              const a = Math.PI * (1.15 - (i / 20) * 1.3);
              const on = fraction !== undefined && i / 20 <= fraction;
              return `<line x1="${40 + Math.cos(a) * 28}" y1="${40 - Math.sin(a) * 28}" x2="${40 + Math.cos(a) * 34}" y2="${40 - Math.sin(a) * 34}" stroke="${on ? color : "rgba(255,255,255,0.15)"}" stroke-width="2" stroke-linecap="round"/>`;
            }).join("");
            return `<div class="w-gauge dial${stale}${sel(it)}"><svg width="80" height="56" viewBox="0 0 80 56">${ticks}<text x="40" y="46" fill="#fff" font-size="13" font-weight="600" text-anchor="middle" font-family="Inter">${e(value)}</text></svg><div class="w-gauge-title">${e(it.props.title)}</div></div>`;
          }
          const icon = it.props.icon
            ? `<foreignObject x="13" y="13" width="18" height="18">${renderIcon(it.props.icon, 18, color)}</foreignObject>`
            : "";
          const label = it.props.icon ? (it.props.subtitle ?? "") : it.props.title;
          return `<div class="w-gauge ring${stale}${sel(it)}">${ringSvg(fraction, color, 44, 5, icon)}<div><div class="w-gauge-value">${e(value)}</div><div class="w-gauge-title">${e(label)}</div></div></div>`;
        })
        .join("");
      return { body: `<div class="w-gauges">${gauges}</div>${pageDots(items.length, per)}`, panel };
    }
    case "Widget.List": {
      if (items.length === 0) return { body: empty(), panel };
      const rowsLayout = root.props.layout === "rows";
      if (rowsLayout) {
        const rows = items
          .slice(0, 6)
          .map((it) => {
            const sub = textValue(it.props.subtitle);
            return `<div class="w-row${sel(it)}">${it.props.icon ? renderIcon(it.props.icon, 16) : ""}<span class="w-row-title">${e(it.props.title)}</span>${sub.value ? `<span class="w-row-sub" style="${sub.color ? `color:${sub.color}` : ""}">${e(sub.value)}</span>` : ""}<span class="w-row-acc">${widgetAccessories(it.props.accessories)}</span></div>`;
          })
          .join("");
        return { body: `<div class="w-rows">${rows}</div>${items.length > 6 ? pageDots(items.length, 6) : ""}`, panel };
      }
      const per = perPage(innerWidth, 150);
      const tiles = items
        .slice(0, per)
        .map((it) => {
          const sub = textValue(it.props.subtitle);
          return `<div class="w-tile${sel(it)}"><div class="w-tile-top">${it.props.icon ? renderIcon(it.props.icon, 16) : ""}<span style="color:${sub.color ?? SECONDARY}">${e(sub.value)}</span>${widgetAccessories(it.props.accessories)}</div><div class="w-tile-title">${e(it.props.title)}</div></div>`;
        })
        .join("");
      return {
        body: `<div class="w-tiles" style="grid-template-columns:repeat(${per},1fr)">${tiles}</div>${pageDots(items.length, per)}`,
        panel,
      };
    }
    case "Widget.Status":
      return {
        body: `<div class="w-status"><div class="w-status-title">${e(root.props.title)}</div><div class="w-status-sub">${e(root.props.subtitle ?? "")}</div></div>`,
        panel,
      };
    case "Widget.Timer": {
      const now = Date.now();
      const ends = toDate(root.props.endsAt)?.getTime();
      const started = toDate(root.props.startedAt)?.getTime();
      const at = toDate(root.props.pausedAt)?.getTime() ?? now;
      if (ends === undefined && started === undefined) return { body: empty(), panel };
      const ms = ends !== undefined ? Math.max(0, ends - at) : at - (started ?? at);
      const t = Math.floor(ms / 1000);
      const time = `${Math.floor(t / 3600) ? `${Math.floor(t / 3600)}:` : ""}${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
      const duration = root.props.duration as number | undefined;
      const bar =
        duration && ends !== undefined
          ? `<div class="w-bar"><span style="width:${Math.min(100, (1 - ms / duration) * 100)}%;background:${resolveColor(root.props.color) ?? "#fff"}"></span></div>`
          : "";
      return {
        body: `<div class="w-timer"><div class="w-timer-time">${time}</div><div class="w-status-title">${e(root.props.title)}</div><div class="w-status-sub">${e(root.props.subtitle ?? "")}</div>${bar}</div>`,
        panel,
      };
    }
    case "Widget.Media": {
      const media = root.props.media as { title: string; artist?: string } | undefined;
      if (!media) return { body: empty(), panel };
      return {
        body: `<div class="w-status"><div class="w-status-title">${e(media.title)}</div><div class="w-status-sub">${e(media.artist ?? "")}</div></div>`,
        panel,
      };
    }
    default:
      return {
        body: `<div class="w-empty"><div class="w-empty-title">Unsupported widget root: ${e(root.type)}</div></div>`,
        panel,
      };
  }
};

// ------------------------------------------------------------------ page

const toastHtml = (h: HarnessState) => {
  const t = h.toasts.at(-1);
  if (!t) return "";
  const icon =
    t.style === "FAILURE"
      ? lucideSvg("circle-x", 14, "#FF6363")
      : t.style === "ANIMATED"
        ? lucideSvg("loader-circle", 14, SECONDARY)
        : lucideSvg("circle-check", 14, "#59D499");
  return `<span class="toast">${icon}<span class="toast-title">${e(t.title)}</span>${t.message ? `<span class="toast-msg">${e(t.message)}</span>` : ""}</span>`;
};

const alertHtml = (h: HarnessState, extensionIcon: string) => {
  const a = h.alerts.at(-1);
  if (!a) return "";
  const destructive = a.primaryAction?.style === "DESTRUCTIVE";
  return `<div class="alert-backdrop"><div class="alert">${renderIcon(a.icon ?? extensionIcon, 44)}<div class="alert-title">${e(a.title)}</div>${a.message ? `<div class="alert-msg">${e(a.message)}</div>` : ""}<div class="alert-buttons"><span class="btn">${e(a.dismissAction?.title ?? "Cancel")}</span><span class="btn primary${destructive ? " destructive" : ""}">${e(a.primaryAction?.title ?? "OK")}</span></div></div></div>`;
};

const harnessLog = (page: PageOptions) => {
  const h = page.harness;
  const rows: [string, string[]][] = [
    ["Toasts", h.toasts.map((t) => `${t.style}: ${t.title}${t.message ? ` — ${t.message}` : ""}`)],
    ["HUDs", h.huds],
    [
      "Alerts",
      h.alerts.map(
        (a) =>
          `${a.title}${a.message ? ` — ${a.message}` : ""} [${a.primaryAction?.title ?? "OK"}${a.primaryAction?.style ? ` (${a.primaryAction.style})` : ""}] → answered ${h.confirmAnswer ? "confirm" : "cancel"}`,
      ),
    ],
    ["Opened", h.opened],
    ["Clipboard", h.clipboard],
    ["launchCommand", h.launched.map((l) => JSON.stringify(l))],
    [
      "Stripe calls",
      page.stripeCalls.map(
        (c) =>
          `${c.via === "fetch" ? "fetch" : "sdk"} ${c.resource}.${c.method}(${JSON.stringify(c.args).slice(1, -1).slice(0, 240)})`,
      ),
    ],
    ["Errors", h.errors],
    ["Console", h.logs],
  ];
  return `<section class="log"><h2>Harness log (not part of the screenshot)</h2>${rows
    .filter(([, v]) => v.length)
    .map(([k, v]) => `<h3>${e(k)}</h3><ul>${v.map((x) => `<li>${e(x)}</li>`).join("")}</ul>`)
    .join("")}</section>`;
};

const footerNote = (page: PageOptions) =>
  `<div class="harness-note">Rendered by the offline preview harness, not by Raycast · ${e(page.entry)} · ${e(page.flags)} · fixture data</div>`;

export const renderPage = (page: PageOptions): string => {
  const view = page.views[page.views.length - 1] ?? [];
  const depth = page.views.length - 1;
  let stage: string;

  if (page.kind === "widget") {
    const cardWidth = page.width ?? 360;
    const root = view.find(
      (n) => n.type.startsWith("Widget.") && !n.type.endsWith(".Item") && n.type !== "Widget.EmptyState",
    );
    const { body, panel } = root
      ? renderWidget(root, page, cardWidth)
      : {
          body: `<div class="w-empty"><div class="w-empty-title">${e(page.error ?? "Widget rendered no template")}</div></div>`,
          panel: undefined,
        };
    const loadingDot = root?.props.isLoading ? '<span class="w-loading" title="isLoading">Loading</span>' : "";
    stage = `<div class="stage widget-stage"><div class="w-card" style="width:${cardWidth}px"><div class="w-header">${renderIcon(page.extensionIcon, 16)}<span class="w-name">${e(page.title)}</span>${loadingDot}</div>${body}</div>${page.showActions ? `<div class="w-actions">${renderActionPanel(panel, page.submenu, false)}</div>` : ""}${footerNote(page)}</div>`;
  } else {
    const root = view.find((n) => ["List", "Grid", "Detail", "Form"].includes(n.type));
    let body = "";
    let panel: TNode[] | undefined;
    let searchBar = "";
    let loading = false;
    let navTitle: string | undefined;
    let isForm = false;
    if (page.error) {
      body = `<div class="error-view">${lucideSvg("triangle-alert", 40, "#FF6363")}<div class="empty-title">Error</div><pre>${e(page.error)}</pre></div>`;
    } else if (!root) {
      body = `<div class="empty-view"><div class="empty-title">Nothing rendered</div><div class="empty-desc">The command did not render a List, Detail, Form or Grid.</div></div>`;
    } else if (root.type === "List" || root.type === "Grid") {
      ({ body, panel, searchBar, loading, navTitle } = renderList(root, page));
    } else if (root.type === "Detail") {
      body = renderDetail(root);
      panel = root.slots.actions;
      loading = !!root.props.isLoading;
      navTitle = root.props.navigationTitle as string | undefined;
      searchBar = `<div class="nav-title">${e(navTitle ?? page.title)}</div>`;
    } else if (root.type === "Form") {
      body = renderForm(root);
      panel = root.slots.actions;
      loading = !!root.props.isLoading;
      navTitle = root.props.navigationTitle as string | undefined;
      searchBar = `<div class="nav-title">${e(navTitle ?? page.title)}</div>`;
      isForm = true;
    }
    const back = depth > 0 ? `<span class="back">${lucideSvg("arrow-left", 16, "rgba(255,255,255,0.7)")}</span>` : "";
    const entries = actionEntries(panel, isForm).flatMap((s) => s.items);
    const primary = entries[0];
    const toast = toastHtml(page.harness);
    const left = toast || `${renderIcon(page.extensionIcon, 16)}<span class="nav">${e(navTitle ?? page.title)}</span>`;
    const right = primary
      ? `<span class="primary">${e(primary.title)}</span>${kbd(primary.shortcut)}<span class="divider"></span><span class="actions-btn">Actions</span>${kbd(["⌘", "K"])}`
      : "";
    const height = page.full ? "auto" : `${page.height ?? 475}px`;
    stage = `<div class="stage"><div class="window" style="height:${height}"><div class="searchbar">${back}${searchBar}</div><div class="loading-bar${loading ? " on" : ""}"></div><div class="content">${body}</div><div class="actionbar"><div class="ab-left">${left}</div><div class="ab-right">${right}</div></div>${page.showActions ? renderActionPanel(panel, page.submenu, isForm) : ""}${alertHtml(page.harness, page.extensionIcon)}</div>${footerNote(page)}</div>`;
  }

  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(page.entry)} · preview</title><style>${CSS}</style></head><body>${stage}${harnessLog(page)}<script>document.getElementById("selected")?.scrollIntoView({block:"nearest"});</script></body></html>`;
};

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#0b0b10;font-family:Inter,-apple-system,"SF Pro Text","Segoe UI",sans-serif;color:rgba(255,255,255,0.92);-webkit-font-smoothing:antialiased}
.stage{display:inline-flex;flex-direction:column;align-items:center;padding:40px 48px 18px;background:radial-gradient(circle at 20% 10%,#3a2f7a 0,#1b1640 35%,#0d0d18 75%);min-width:846px}
.widget-stage{min-width:0;padding:32px 36px 16px}
.window{position:relative;width:750px;display:flex;flex-direction:column;background:rgba(28,28,31,0.98);border:1px solid rgba(255,255,255,0.12);border-radius:12px;box-shadow:0 30px 80px rgba(0,0,0,0.55),0 0 0 0.5px rgba(0,0,0,0.6);overflow:hidden}
.searchbar{height:56px;flex:none;display:flex;align-items:center;gap:10px;padding:0 16px;border-bottom:1px solid rgba(255,255,255,0.08)}
.back{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:6px;background:rgba(255,255,255,0.08)}
.search{flex:1;background:transparent;border:0;outline:0;color:#fff;font:inherit;font-size:16px}
.search::placeholder{color:rgba(255,255,255,0.4)}
.nav-title{flex:1;font-size:15px;font-weight:500}
.dropdown{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:6px;background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.08);font-size:13px;color:rgba(255,255,255,0.85)}
.loading-bar{height:1px;flex:none;background:transparent}
.loading-bar.on{height:2px;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.65) 45%,transparent 70%)}
.content{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.list-pane{flex:1;overflow:hidden;padding:4px 8px 8px}
.split{flex:1;display:flex;min-height:0}
.list-pane.narrow{flex:0 0 40%;min-width:0}
.detail-pane{flex:1;min-width:0;border-left:1px solid rgba(255,255,255,0.08);overflow:hidden;padding:12px 16px}
.section-header{font-size:12px;font-weight:600;color:rgba(255,255,255,0.5);padding:10px 8px 5px;display:flex;gap:8px}
.section-sub{font-weight:400;color:rgba(255,255,255,0.4)}
.row{height:40px;display:flex;align-items:center;gap:10px;padding:0 8px;border-radius:8px;font-size:14px;white-space:nowrap}
.row.selected{background:rgba(255,255,255,0.1)}
.row-icon{flex:none;display:inline-flex;width:20px;justify-content:center}
.row-title{flex:none;max-width:60%;overflow:hidden;text-overflow:ellipsis}
.narrow .row-title{max-width:100%;flex:0 1 auto;min-width:40%}
.row-sub{color:rgba(255,255,255,0.5);overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.narrow .row-sub{flex:0 100 auto}
.row-acc{margin-left:auto;display:flex;gap:10px;align-items:center;flex:none;padding-left:8px}
.acc{display:inline-flex;align-items:center;gap:5px;font-size:13px}
.tag{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:5px;font-size:12px;font-weight:500;line-height:16px}
.more{font-size:11px;color:rgba(255,255,255,0.35);padding:8px}
.ico{flex:none;display:inline-block;vertical-align:middle}
.ico-text{display:inline-flex;align-items:center;justify-content:center;line-height:1}
.markdown{font-size:14px;line-height:1.55;color:rgba(255,255,255,0.88)}
.markdown.full{flex:1;padding:16px 22px;overflow:hidden}
.markdown h1{font-size:22px;margin:0 0 10px}.markdown h2{font-size:18px;margin:14px 0 8px}.markdown h3{font-size:15px;margin:12px 0 6px}
.markdown p{margin:0 0 10px}.markdown code{font-family:"JetBrains Mono",monospace;font-size:12.5px;background:rgba(255,255,255,0.08);padding:1px 4px;border-radius:4px}
.markdown pre{background:rgba(255,255,255,0.06);padding:10px;border-radius:8px;overflow:hidden}.markdown pre code{background:none;padding:0}
.markdown table{border-collapse:collapse;font-size:13px;margin:6px 0 12px}.markdown th,.markdown td{border:1px solid rgba(255,255,255,0.12);padding:4px 8px;text-align:left}
.markdown a{color:#56C2FF;text-decoration:none}.markdown ul,.markdown ol{padding-left:20px;margin:0 0 10px}
.markdown blockquote{margin:0 0 10px;padding-left:10px;border-left:3px solid rgba(255,255,255,0.2);color:rgba(255,255,255,0.65)}
.md-img{width:auto;height:64px}
.detail-side{flex:0 0 34%;border-left:1px solid rgba(255,255,255,0.08);padding:14px 16px;overflow:hidden}
.metadata{font-size:13px}
.meta-row{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:30px}
.meta-row.stacked{flex-direction:column;align-items:flex-start;gap:3px;padding:6px 0;min-height:0}
.meta-title{color:rgba(255,255,255,0.5);flex:none}
.meta-heading .meta-title{color:rgba(255,255,255,0.75);font-weight:600}
.meta-value{display:inline-flex;align-items:center;gap:6px;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.meta-link{color:#56C2FF}
.tags{gap:4px}
.md-sep{height:1px;background:rgba(255,255,255,0.08);margin:6px 0}
.md-sep.wide{margin:10px -16px}
.pane-loading{color:rgba(255,255,255,0.4);font-size:12px}
.empty-view,.error-view{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px 60px;text-align:center}
.empty-title{font-size:15px;font-weight:600}
.empty-desc{font-size:13px;color:rgba(255,255,255,0.5);white-space:pre-line;line-height:1.5;max-width:480px}
.error-view pre{font-size:12px;color:rgba(255,255,255,0.7);white-space:pre-wrap;max-width:620px;text-align:left}
.actionbar{height:40px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 10px 0 14px;border-top:1px solid rgba(255,255,255,0.08);background:rgba(255,255,255,0.02);font-size:12.5px}
.ab-left,.ab-right{display:flex;align-items:center;gap:7px;min-width:0}
.ab-left .nav{color:rgba(255,255,255,0.6);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.primary{font-weight:500}
.actions-btn{color:rgba(255,255,255,0.6)}
.divider{width:1px;height:14px;background:rgba(255,255,255,0.15);margin:0 4px}
kbd{display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:20px;padding:0 5px;border-radius:4px;background:rgba(255,255,255,0.1);font:500 11.5px Inter,sans-serif;color:rgba(255,255,255,0.8);margin-left:2px}
.toast{display:inline-flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
.toast-msg{color:rgba(255,255,255,0.5);overflow:hidden;text-overflow:ellipsis}
.action-panel{position:absolute;right:10px;bottom:46px;width:360px;max-height:calc(100% - 66px);overflow:hidden;background:rgba(42,42,46,0.98);border:1px solid rgba(255,255,255,0.12);border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,0.6);padding:6px;font-size:13.5px;z-index:5}
.w-actions .action-panel{position:static;margin-top:10px}
.ap-heading{font-size:12px;font-weight:600;color:rgba(255,255,255,0.75);padding:6px 8px}
.ap-section{font-size:11.5px;font-weight:600;color:rgba(255,255,255,0.45);padding:8px 8px 4px}
.ap-row{height:34px;display:flex;align-items:center;gap:9px;padding:0 8px;border-radius:6px}
.ap-row.selected{background:rgba(255,255,255,0.1)}
.ap-row.destructive .ap-title{color:#FF6363}
.ap-icon{display:inline-flex;width:18px;justify-content:center}
.ap-title{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ap-keys{display:flex;align-items:center;gap:1px}
.chev{display:inline-flex;margin-left:4px}
.ap-sep{height:1px;background:rgba(255,255,255,0.08);margin:5px 2px}
.ap-search{margin-top:6px;border-top:1px solid rgba(255,255,255,0.08);padding:9px 8px 4px;color:rgba(255,255,255,0.35);font-size:13px}
.ap-empty{padding:10px;color:rgba(255,255,255,0.4)}
.alert-backdrop{position:absolute;inset:0;background:rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;z-index:10}
.alert{width:300px;background:rgba(44,44,48,0.99);border:1px solid rgba(255,255,255,0.14);border-radius:12px;padding:18px 16px 14px;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,0.6)}
.alert-title{font-weight:600;font-size:14px}
.alert-msg{font-size:12.5px;color:rgba(255,255,255,0.65);white-space:pre-line;line-height:1.45}
.alert-buttons{display:flex;gap:8px;width:100%;margin-top:6px}
.btn{flex:1;padding:6px 0;border-radius:6px;background:rgba(255,255,255,0.1);font-size:13px}
.btn.primary{background:#3b6fe0}.btn.primary.destructive{background:#d9453f}
.form{flex:1;padding:22px 40px 12px 0;overflow:hidden}
.f-row{display:flex;align-items:flex-start;gap:14px;margin-bottom:12px}
.f-label{flex:0 0 34%;text-align:right;font-size:13px;color:rgba(255,255,255,0.75);padding-top:6px}
.f-control{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.f-control:has(.f-check){flex-direction:row;align-items:center;gap:8px;padding-top:5px}
.f-input{min-height:30px;display:flex;align-items:center;gap:6px;padding:5px 9px;border-radius:6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.1);font-size:13px;overflow:hidden;white-space:nowrap}
.f-input.invalid{border-color:#FF6363}
.f-area{min-height:64px;align-items:flex-start;white-space:pre-wrap}
.f-select{justify-content:space-between}.f-select span{flex:1}
.ph{color:rgba(255,255,255,0.35)}
.f-error{font-size:11.5px;color:#FF6363}
.f-info{padding-top:8px}
.f-check{width:16px;height:16px;border-radius:4px;border:1px solid rgba(255,255,255,0.3);display:inline-flex;align-items:center;justify-content:center}
.f-check.on{background:#3b6fe0;border-color:#3b6fe0}
.f-check-label{font-size:13px}
.f-sep{height:1px;background:rgba(255,255,255,0.08);margin:14px 0 14px 20%}
.f-desc{font-size:12.5px;color:rgba(255,255,255,0.6);padding-top:6px;line-height:1.45;white-space:pre-line}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;padding:4px 8px}
.grid-cell{border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}
.grid-cell.selected{background:rgba(255,255,255,0.1)}
.grid-content{height:90px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.05);border-radius:8px}
.grid-title{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.widget-stage .harness-note{white-space:normal;max-width:440px}
.harness-note{margin-top:14px;font-size:11px;color:rgba(255,255,255,0.5);letter-spacing:0.01em;text-align:center;white-space:nowrap}
.w-card{background:rgba(30,30,34,0.97);border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:12px 14px 14px;box-shadow:0 20px 50px rgba(0,0,0,0.5)}
.w-header{display:flex;align-items:center;gap:7px;font-size:12px;color:rgba(255,255,255,0.6);margin-bottom:10px}
.w-name{font-weight:600}
.w-loading{margin-left:auto;font-size:10.5px;color:rgba(255,255,255,0.4)}
.w-stats{display:flex;gap:14px;align-items:center}
.w-rings{flex:none}
.w-stat-grid{flex:1;display:grid;gap:10px 14px}
.w-stat{min-width:0;border-radius:8px}
.w-stat-value{font-size:20px;font-weight:600;letter-spacing:-0.01em;display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.w-dot{width:7px;height:7px;border-radius:50%;flex:none}
.w-stat-title{font-size:12px;color:rgba(255,255,255,0.55);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.w-charts{display:flex;gap:12px}
.w-chart-head{display:flex;justify-content:space-between;align-items:baseline;gap:6px;font-size:12px;margin-bottom:6px;white-space:nowrap}
.w-chart-title{font-weight:500;overflow:hidden;text-overflow:ellipsis;min-width:0}
.w-chart-acc{display:flex;gap:6px;flex:none}
.w-acc{display:inline-flex;align-items:center;gap:3px;font-size:12px}
.w-gauges{display:flex;gap:14px;justify-content:space-around}
.w-gauge{display:flex;align-items:center;gap:8px}
.w-gauge.dial{flex-direction:column;gap:2px}
.w-gauge.stale{opacity:0.5}
.w-gauge-value{font-size:16px;font-weight:600}
.w-gauge-title{font-size:11.5px;color:rgba(255,255,255,0.55)}
.w-rows{display:flex;flex-direction:column;gap:2px}
.w-row{display:flex;align-items:center;gap:8px;height:28px;font-size:13px;white-space:nowrap;border-radius:6px;padding:0 4px}
.w-row-title{overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.w-row-sub{color:rgba(255,255,255,0.5);overflow:hidden;text-overflow:ellipsis;min-width:0;flex:0 1 auto}
.w-row-acc{margin-left:auto;display:flex;gap:8px;flex:none}
.w-tiles{display:grid;gap:10px}
.w-tile{background:rgba(255,255,255,0.05);border-radius:10px;padding:9px 10px;min-width:0}
.w-tile-top{display:flex;align-items:center;gap:5px;font-size:11.5px;white-space:nowrap;overflow:hidden}
.w-tile-title{font-size:14px;font-weight:600;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.w-selected{outline:1.5px solid rgba(255,255,255,0.35);outline-offset:2px}
.w-status,.w-timer{display:flex;flex-direction:column;gap:3px}
.w-status-title{font-size:15px;font-weight:600}
.w-status-sub{font-size:12px;color:rgba(255,255,255,0.55)}
.w-timer-time{font-size:28px;font-weight:600;font-variant-numeric:tabular-nums}
.w-bar{height:4px;border-radius:2px;background:rgba(255,255,255,0.12);margin-top:6px;overflow:hidden}.w-bar span{display:block;height:100%}
.w-empty{padding:10px 0;text-align:center}
.w-empty-title{font-size:14px;font-weight:600}
.w-empty-sub{font-size:12px;color:rgba(255,255,255,0.55);margin-top:3px}
.w-skeleton{display:flex;flex-direction:column;gap:8px}.w-skeleton span{height:12px;border-radius:4px;background:rgba(255,255,255,0.08)}.w-skeleton span:nth-child(2){width:70%}.w-skeleton span:nth-child(3){width:45%}
.w-dots{display:flex;justify-content:center;gap:5px;margin-top:10px}.w-dots span{width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,0.25)}.w-dots span.on{background:rgba(255,255,255,0.8)}
.log{font:12px/1.5 "JetBrains Mono",monospace;color:#bbb;padding:16px 24px;max-width:1100px}
.log h2{font:600 13px Inter,sans-serif;color:#ddd}.log h3{font:600 12px Inter,sans-serif;color:#aaa;margin:12px 0 4px}.log ul{margin:0;padding-left:18px}
`;
