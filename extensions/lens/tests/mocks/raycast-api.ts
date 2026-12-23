import { vi } from "vitest";

export const Action = Object.assign(vi.fn(), { CopyToClipboard: vi.fn() });
export const ActionPanel = Object.assign(vi.fn(), { Section: vi.fn() });
export const Icon = {
  AppWindow: "app-window",
  ArrowClockwise: "arrow-clockwise",
  Checkmark: "checkmark",
  Folder: "folder",
  Globe: "globe",
  Link: "link",
  Mobile: "mobile",
  Tray: "tray",
  Undo: "undo",
  Warning: "warning",
};
export const Keyboard = {
  Shortcut: {
    Common: {
      Copy: "shift-cmd-c",
      Refresh: "cmd-r",
    },
  },
};
export const List = Object.assign(vi.fn(), { EmptyView: vi.fn(), Item: vi.fn() });

export const BrowserExtension = {
  getTabs: vi.fn(),
};

export const Clipboard = {
  readText: vi.fn(),
};

export const environment = {
  canAccess: vi.fn(),
};

export const getApplications = vi.fn();
export const getSelectedText = vi.fn();
export const LocalStorage = {
  getItem: vi.fn(),
  setItem: vi.fn(),
};
export const open = vi.fn();
export const showHUD = vi.fn();
export const showToast = vi.fn();

export const Toast = {
  Style: {
    Failure: "failure",
    Success: "success",
  },
};

export const LaunchProps = undefined;
