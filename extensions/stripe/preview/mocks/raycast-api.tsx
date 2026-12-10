/**
 * Offline mock of `@raycast/api` for the preview harness.
 *
 * UI components render `<rc-node data-type="…">` host elements into jsdom and record their props in the harness
 * registry; element-valued props (actions, detail, metadata, searchBarAccessory, …) are rendered into `<rc-slot>`
 * children so hooks inside them run exactly as they would in Raycast. The renderer (`preview/runtime/html.ts`) walks
 * that tree and draws a static page. Non-UI APIs record what they were asked to do in the harness state.
 */
import {
  Fragment,
  createElement,
  forwardRef,
  useId,
  useImperativeHandle,
  useContext,
  createContext,
  type ReactNode,
} from "react";
import fs from "node:fs";
import path from "node:path";
import { state, track, type AlertRecord } from "../runtime/state";

// ------------------------------------------------------------------ host components

type AnyProps = Record<string, unknown> & { children?: ReactNode };

const SLOT_PROPS = ["actions", "detail", "metadata", "searchBarAccessory", "accessory", "content"] as const;

const hostRender = (type: string, props: AnyProps, id: string) => {
  state().registry.set(id, { type, props });
  const slots = SLOT_PROPS.filter((name) => {
    const v = props[name];
    return v !== null && typeof v === "object" && !Array.isArray(v) && "$$typeof" in (v as object);
  }).map((name) => createElement("rc-slot", { key: `slot-${name}`, "data-slot": name }, props[name] as ReactNode));
  return createElement("rc-node", { "data-id": id, "data-type": type }, ...slots, props.children as ReactNode);
};

function host<P extends object = AnyProps>(type: string) {
  const Component = (props: P) => {
    const id = useId();
    return hostRender(type, props as AnyProps, id);
  };
  Component.displayName = type;
  return Component;
}

/** Form fields are ref-forwarding in Raycast (`focus()`, `reset()`). */
function formField(type: string) {
  const Component = forwardRef<unknown, AnyProps>((props, ref) => {
    const id = useId();
    useImperativeHandle(ref, () => ({ focus: () => undefined, reset: () => undefined }));
    return hostRender(type, props, id);
  });
  Component.displayName = type;
  return Component;
}

// ------------------------------------------------------------------ enums & values

const readIconEnum = (): Record<string, string> => {
  const candidates = [path.resolve(process.cwd(), "node_modules/@raycast/api/types/index.d.ts")];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    const block = src.match(/export declare enum Icon \{([\s\S]*?)\n\}/);
    if (!block) continue;
    return Object.fromEntries([...block[1].matchAll(/^\s+(\w+) = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
  }
  return {};
};

const iconValues = readIconEnum();
export const Icon = new Proxy(iconValues, {
  get: (target, key: string) => target[key] ?? `${key.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}-16`,
}) as Record<string, string>;

export const Color = {
  Blue: "raycast-blue",
  Green: "raycast-green",
  Magenta: "raycast-magenta",
  Orange: "raycast-orange",
  Purple: "raycast-purple",
  Red: "raycast-red",
  Yellow: "raycast-yellow",
  PrimaryText: "raycast-primary-text",
  SecondaryText: "raycast-secondary-text",
} as const;

export const Image = { Mask: { Circle: "circle", RoundedRectangle: "roundedRectangle" } };

export const Keyboard = {
  Shortcut: {
    Common: {
      Copy: { modifiers: ["cmd", "shift"], key: "c" },
      CopyDeeplink: { modifiers: ["cmd", "shift"], key: "c" },
      CopyName: { modifiers: ["cmd", "shift"], key: "." },
      CopyPath: { modifiers: ["cmd", "shift"], key: "," },
      Save: { modifiers: ["cmd"], key: "s" },
      Duplicate: { modifiers: ["cmd"], key: "d" },
      Edit: { modifiers: ["cmd"], key: "e" },
      MoveDown: { modifiers: ["cmd", "shift"], key: "arrowDown" },
      MoveUp: { modifiers: ["cmd", "shift"], key: "arrowUp" },
      New: { modifiers: ["cmd"], key: "n" },
      Open: { modifiers: ["cmd"], key: "o" },
      OpenWith: { modifiers: ["cmd", "shift"], key: "o" },
      Pin: { modifiers: ["cmd", "shift"], key: "p" },
      Refresh: { modifiers: ["cmd"], key: "r" },
      Remove: { modifiers: ["ctrl"], key: "x" },
      RemoveAll: { modifiers: ["ctrl", "shift"], key: "x" },
      ToggleQuickLook: { modifiers: ["cmd"], key: "y" },
    },
  },
};

export enum LaunchType {
  UserInitiated = "userInitiated",
  Background = "background",
}

export const environment = {
  get appearance() {
    return "dark";
  },
  theme: "dark",
  textSize: "medium",
  raycastVersion: "2.16.0",
  ownerOrAuthorName: "pradeepb28",
  extensionName: "stripe",
  get commandName() {
    return state().commandName;
  },
  get commandMode() {
    return "view";
  },
  get entryPointType() {
    return state().entryKind;
  },
  get entryPointName() {
    return state().commandName;
  },
  get entryPointMode() {
    return "view";
  },
  get launchType() {
    return state().entryKind === "widget" ? LaunchType.Background : LaunchType.UserInitiated;
  },
  assetsPath: path.resolve(process.cwd(), "assets"),
  supportPath: path.resolve(process.cwd(), "preview/out/.support"),
  isDevelopment: true,
  canAccess: () => true,
};

// ------------------------------------------------------------------ Navigation

type Navigation = { push: (component: ReactNode) => void; pop: () => void };
type NavigationState = Navigation & { stack: ReactNode[]; mode: "root" | "inherit" };
export const NavigationContext = createContext<NavigationState | null>(null);
const DepthContext = createContext(0);

export const useNavigation = (): Navigation => {
  const nav = useContext(NavigationContext);
  return (
    nav ?? {
      push: () => void state().errors.push("useNavigation().push called outside a navigation root"),
      pop: () => undefined,
    }
  );
};

/**
 * Top-level views (List, Detail, Form, Grid). In "inherit" mode the first view renders pushed views next to itself,
 * i.e. inside every provider the command wrapped it in; in "root" mode the navigation root renders them (see render.tsx).
 */
function viewHost(type: string) {
  const Inner = host(type);
  const View = (props: AnyProps) => {
    const nav = useContext(NavigationContext);
    const depth = useContext(DepthContext);
    const self = createElement(Inner, props);
    if (!nav || nav.mode !== "inherit" || depth !== 0 || nav.stack.length === 0) return self;
    return createElement(
      Fragment,
      null,
      self,
      ...nav.stack.map((el, i) =>
        createElement(
          DepthContext.Provider,
          { key: `nav-${i}`, value: i + 1 },
          createElement("rc-view", { "data-depth": i + 1 }, el),
        ),
      ),
    );
  };
  View.displayName = type;
  return View;
}
export const NavigationDepth = DepthContext;

// ------------------------------------------------------------------ List

const ListDropdown = Object.assign(host("List.Dropdown"), {
  Item: host("List.Dropdown.Item"),
  Section: host("List.Dropdown.Section"),
});
const ListItemDetailMetadata = Object.assign(host("Metadata"), {
  Label: host("Metadata.Label"),
  Separator: host("Metadata.Separator"),
  Link: host("Metadata.Link"),
  TagList: Object.assign(host("Metadata.TagList"), { Item: host("Metadata.TagList.Item") }),
});
export const List = Object.assign(viewHost("List"), {
  Item: Object.assign(host("List.Item"), {
    Detail: Object.assign(host("List.Item.Detail"), { Metadata: ListItemDetailMetadata }),
  }),
  Section: host("List.Section"),
  Dropdown: ListDropdown,
  EmptyView: host("List.EmptyView"),
});

export const Grid = Object.assign(viewHost("Grid"), {
  Item: host("Grid.Item"),
  Section: host("Grid.Section"),
  Dropdown: ListDropdown,
  EmptyView: host("List.EmptyView"),
  Inset: { Small: "small", Medium: "medium", Large: "large" },
  ItemSize: { Small: "small", Medium: "medium", Large: "large" },
  Fit: { Contain: "contain", Fill: "fill" },
});

export const Detail = Object.assign(viewHost("Detail"), { Metadata: ListItemDetailMetadata });

export const Form = Object.assign(viewHost("Form"), {
  TextField: formField("Form.TextField"),
  PasswordField: formField("Form.PasswordField"),
  TextArea: formField("Form.TextArea"),
  Checkbox: formField("Form.Checkbox"),
  DatePicker: Object.assign(formField("Form.DatePicker"), {
    Type: { Date: "date", DateTime: "date_time" },
    isFullDay: () => false,
  }),
  Dropdown: Object.assign(formField("Form.Dropdown"), {
    Item: host("Form.Dropdown.Item"),
    Section: host("Form.Dropdown.Section"),
  }),
  TagPicker: Object.assign(formField("Form.TagPicker"), { Item: host("Form.TagPicker.Item") }),
  FilePicker: formField("Form.FilePicker"),
  Separator: host("Form.Separator"),
  Description: host("Form.Description"),
  LinkAccessory: host("Form.LinkAccessory"),
});

// ------------------------------------------------------------------ Actions

export const ActionPanel = Object.assign(host("ActionPanel"), {
  Section: host("ActionPanel.Section"),
  Submenu: host("ActionPanel.Submenu"),
});

const actionStyle = { Regular: "regular", Destructive: "destructive" };
export const Action = Object.assign(host("Action"), {
  Style: actionStyle,
  OpenInBrowser: host("Action.OpenInBrowser"),
  CopyToClipboard: host("Action.CopyToClipboard"),
  Paste: host("Action.Paste"),
  Push: host("Action.Push"),
  SubmitForm: host("Action.SubmitForm"),
  Open: host("Action.Open"),
  OpenWith: host("Action.OpenWith"),
  ShowInFinder: host("Action.ShowInFinder"),
  Trash: host("Action.Trash"),
  CreateQuicklink: host("Action.CreateQuicklink"),
  CreateSnippet: host("Action.CreateSnippet"),
  PickDate: Object.assign(host("Action.PickDate"), { Type: { Date: "date", DateTime: "date_time" } }),
  ToggleQuickLook: host("Action.ToggleQuickLook"),
});

// ------------------------------------------------------------------ Widgets

export const Widget = {
  EmptyState: host("Widget.EmptyState"),
  Stats: Object.assign(host("Widget.Stats"), { Item: host("Widget.Stats.Item") }),
  Charts: Object.assign(host("Widget.Charts"), { Item: host("Widget.Charts.Item") }),
  Gauges: Object.assign(host("Widget.Gauges"), {
    Item: host("Widget.Gauges.Item"),
    Variant: { Ring: "ring", Dial: "dial" },
  }),
  List: Object.assign(host("Widget.List"), {
    Item: host("Widget.List.Item"),
    Layout: { Tiles: "tiles", Rows: "rows" },
  }),
  Media: host("Widget.Media"),
  Status: host("Widget.Status"),
  Timer: host("Widget.Timer"),
};

// ------------------------------------------------------------------ Feedback

export class Toast {
  static Style = { Success: "SUCCESS", Failure: "FAILURE", Animated: "ANIMATED" };
  style: string;
  title: string;
  message?: string;
  primaryAction?: { title: string };
  secondaryAction?: { title: string };
  constructor(options: { style?: string; title: string; message?: string; primaryAction?: { title: string } }) {
    this.style = options.style ?? Toast.Style.Success;
    this.title = options.title;
    this.message = options.message;
    this.primaryAction = options.primaryAction;
  }
  async show() {
    state().toasts.push(this);
  }
  async hide() {
    const toasts = state().toasts;
    const i = toasts.indexOf(this);
    if (i >= 0) toasts.splice(i, 1);
  }
}

export const showToast = async (
  styleOrOptions: string | { style?: string; title: string; message?: string; primaryAction?: { title: string } },
  title?: string,
  message?: string,
): Promise<Toast> => {
  const toast =
    typeof styleOrOptions === "string"
      ? new Toast({ style: styleOrOptions, title: title ?? "", message })
      : new Toast(styleOrOptions);
  await toast.show();
  return toast;
};

export const showHUD = async (title: string) => {
  state().huds.push(title);
};

export const Alert = { ActionStyle: { Default: "DEFAULT", Cancel: "CANCEL", Destructive: "DESTRUCTIVE" } };

/** Records the alert so the preview can draw it, then answers with `state().confirmAnswer` (false by default). */
export const confirmAlert = async (
  options: AlertRecord & { primaryAction?: { onAction?: () => void }; dismissAction?: { onAction?: () => void } },
) => {
  state().alerts.push(options);
  const answer = state().confirmAnswer;
  if (answer) (options.primaryAction as { onAction?: () => void } | undefined)?.onAction?.();
  else (options.dismissAction as { onAction?: () => void } | undefined)?.onAction?.();
  return answer;
};

// ------------------------------------------------------------------ Storage, preferences, system

export const LocalStorage = {
  getItem: async <T = string,>(key: string) => track(Promise.resolve(state().localStorage.get(key) as T | undefined)),
  setItem: async (key: string, value: string | number | boolean) => {
    state().localStorage.set(key, value);
  },
  removeItem: async (key: string) => {
    state().localStorage.delete(key);
  },
  allItems: async () => Object.fromEntries(state().localStorage),
  clear: async () => state().localStorage.clear(),
};

export class Cache {
  private data = new Map<string, string>();
  get = (key: string) => this.data.get(key);
  set = (key: string, value: string) => void this.data.set(key, value);
  has = (key: string) => this.data.has(key);
  remove = (key: string) => this.data.delete(key);
  clear = () => this.data.clear();
  subscribe = () => () => undefined;
  get isEmpty() {
    return this.data.size === 0;
  }
}

export const getPreferenceValues = <T,>() => ({ ...state().preferences }) as T;

export const Clipboard = {
  copy: async (content: string | { text?: string }) => {
    state().clipboard.push(typeof content === "string" ? content : (content.text ?? JSON.stringify(content)));
  },
  paste: async (content: string | { text?: string }) => {
    state().clipboard.push(typeof content === "string" ? content : (content.text ?? ""));
  },
  readText: async () => state().clipboard.at(-1),
  read: async () => ({ text: state().clipboard.at(-1) }),
  clear: async () => undefined,
};

export const open = async (target: string) => {
  state().opened.push(target);
};
export const openExtensionPreferences = async () => {
  state().opened.push("raycast://extension-preferences");
};
export const openCommandPreferences = async () => {
  state().opened.push("raycast://command-preferences");
};
export const launchCommand = async (options: unknown) => {
  state().launched.push(options);
};
export const closeMainWindow = async () => {
  state().windowClosed = true;
};
export const popToRoot = async () => undefined;
export const clearSearchBar = async () => undefined;
export const updateCommandMetadata = async () => undefined;
export const showInFinder = async () => undefined;
export const trash = async () => undefined;
export const getSelectedText = async () => "";
export const getSelectedFinderItems = async () => [];
export const getFrontmostApplication = async () => ({
  name: "Safari",
  path: "/Applications/Safari.app",
  bundleId: "com.apple.Safari",
});
export const getApplications = async () => [];
export const getDefaultApplication = async () => ({
  name: "Safari",
  path: "/Applications/Safari.app",
  bundleId: "com.apple.Safari",
});
export const captureException = (error: unknown) => {
  state().errors.push(String(error));
};
export const AI = { ask: async () => "", Model: {} };
export const PopToRootType = { Default: "default", Immediate: "immediate", Suspended: "suspended" };
export const LaunchTypeValues = LaunchType;

export default {};
