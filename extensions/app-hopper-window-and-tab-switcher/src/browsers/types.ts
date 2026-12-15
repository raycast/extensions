import type { WindowState } from "../helpers/window-utils";
import type { BrowserProcessIdentity } from "./browser-process";

export interface BrowserInstallation {
  pids: number[];
  windows: { id: number; pid: number }[];
}

export interface BrowserConfig {
  id: string;
  appName: string;
  appPath?: string;
  /** Restrict a shared live session to the installation selected in the app list. */
  installation?: BrowserInstallation;
  engine: "chromium" | "firefox" | "webkit" | "search";
}

export interface BrowserTab {
  id: string;
  title: string;
  url: string;
  /** A named workspace inside the browser. */
  workspace?: string;
  /** Stable browser Space identity when multiple Spaces can share a name. */
  workspaceId?: string;
}

export interface BrowserWindow extends WindowState {
  id: string;
  /** Native identity retained when the companion supplies a different window ID. */
  nativeWindowId?: string;
  title: string;
  tabs: BrowserTab[];
  /** Companion targets with searchable URLs whose sidebar identities are ambiguous. */
  urlSearchTabs?: BrowserTab[];
  /** A native Search window without scriptable tab targets. */
  windowOnlyPID?: number;
  noPublicTabs?: boolean;
  space?: number;
  /** Missing tab controls are unknown, not an empty or single-tab window. */
  tabListUnavailable?: boolean;
  /** Actual active-tab URL from the companion, or native address-bar evidence when tabs are unavailable. */
  activeTabUrl?: string;
  browserProcess?: BrowserProcessIdentity;
  isLastFocused?: boolean;
  focusRevision?: number;
  /** Unresolved native observation that may describe one of these companion windows. */
  possibleDuplicateOf?: string[];
}

export interface BrowserSummary {
  /** A lower bound when windowCountUncertain is true. */
  windows: number;
  tabs?: number;
  windowCountUncertain?: boolean;
}
