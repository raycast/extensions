import { vi } from "vitest";

// Mock Raycast API components and functions
export const showToast = vi.fn();
export const showHUD = vi.fn();
export const closeMainWindow = vi.fn();
export const open = vi.fn();
export const launchCommand = vi.fn();
export const getPreferenceValues = vi.fn();
export const Color = { Red: "red" };

export const Toast = {
  Style: {
    Success: "success",
    Failure: "failure",
    Animated: "animated",
  },
};

export const Icon = {
  Play: "play-icon",
  Stop: "stop-icon",
  Music: "music-icon",
  Star: "star-icon",
  List: "list-icon",
  Grid: "grid-icon",
  ArrowClockwise: "arrow-clockwise-icon",
  ArrowUp: "arrow-up-icon",
  ArrowDown: "arrow-down-icon",
  TwoPeople: "two-people-icon",
  TextDocument: "text-document-icon",
  Link: "link-icon",
  CopyClipboard: "copy-clipboard-icon",
  Trash: "trash-icon",
  MagnifyingGlass: "magnifying-glass-icon",
};

export const Action = {
  OpenInBrowser: vi.fn(),
  Style: {
    Destructive: "destructive",
  },
};

export const LaunchType = {
  UserInitiated: "user-initiated",
  Background: "background",
};

export const environment = {
  launchType: "background",
  entryPointName: "menu-bar-player",
};

export const LocalStorage = {
  getItem: vi.fn().mockResolvedValue(undefined),
  setItem: vi.fn().mockResolvedValue(undefined),
  removeItem: vi.fn(),
  clear: vi.fn(),
};

// Mock React components
interface MockComponentProps {
  children?: React.ReactNode;
  [key: string]: unknown;
}

export const List = Object.assign(({ children }: MockComponentProps) => children, {
  Item: ({ children }: MockComponentProps) => children,
  Section: ({ children }: MockComponentProps) => children,
  EmptyView: ({ children }: MockComponentProps) => children,
});

export const Grid = Object.assign(({ children }: MockComponentProps) => children, {
  Item: ({ children }: MockComponentProps) => children,
  Section: ({ children }: MockComponentProps) => children,
  EmptyView: ({ children }: MockComponentProps) => children,
});

export const ActionPanel = Object.assign(({ children }: MockComponentProps) => children, {
  Submenu: ({ children }: MockComponentProps) => children,
  Section: ({ children }: MockComponentProps) => children,
});

export const Widget = {
  Media: vi.fn(),
  EmptyState: vi.fn(),
  List: Object.assign(vi.fn(), { Layout: { Rows: "rows" }, Item: vi.fn() }),
};

export const MenuBarExtra = Object.assign(({ children }: MockComponentProps) => children, {
  Item: ({ children }: MockComponentProps) => children,
  Section: ({ children }: MockComponentProps) => children,
});

export const Keyboard = {
  KeyEquivalent: {},
};
