/**
 * Mutable state shared between the mocked Raycast modules and the renderer. One instance per Vite module graph; the CLI
 * invalidates the graph between entries, so every entry starts from a fresh copy.
 */
import type { ReactNode } from "react";

export type NodeRecord = { type: string; props: Record<string, unknown> };

export type ToastRecord = { style: string; title: string; message?: string; primaryAction?: { title: string } };
export type AlertRecord = {
  title: string;
  message?: string;
  icon?: unknown;
  primaryAction?: { title?: string; style?: string };
  dismissAction?: { title?: string; style?: string };
  rememberUserChoice?: boolean;
};

export type HarnessState = {
  /** Props of every mounted mock component, keyed by the `data-id` of its host element. */
  registry: Map<string, NodeRecord>;
  /** Promises started by mocked hooks that have not settled yet. */
  pending: number;
  toasts: ToastRecord[];
  huds: string[];
  alerts: AlertRecord[];
  /** What `confirmAlert` answers. The preview never confirms unless asked (`--confirm`). */
  confirmAnswer: boolean;
  opened: string[];
  clipboard: string[];
  launched: unknown[];
  errors: string[];
  logs: string[];
  localStorage: Map<string, string | number | boolean>;
  preferences: Record<string, unknown>;
  commandName: string;
  entryKind: "command" | "widget";
  navigation: { stack: ReactNode[]; setStack?: (stack: ReactNode[]) => void };
  windowClosed: boolean;
};

const g = globalThis as unknown as { __previewState?: HarnessState };

export const createState = (): HarnessState => ({
  registry: new Map(),
  pending: 0,
  toasts: [],
  huds: [],
  alerts: [],
  confirmAnswer: false,
  opened: [],
  clipboard: [],
  launched: [],
  errors: [],
  logs: [],
  localStorage: new Map(),
  preferences: {},
  commandName: "",
  entryKind: "command",
  navigation: { stack: [] },
  windowClosed: false,
});

/** The current harness state. `resetState` replaces it. */
export const state = (): HarnessState => {
  if (!g.__previewState) g.__previewState = createState();
  return g.__previewState;
};

export const resetState = () => {
  g.__previewState = createState();
  return g.__previewState;
};

/** Wraps a promise so the renderer can wait until every mocked async operation has settled. */
export const track = <T>(promise: Promise<T>): Promise<T> => {
  const s = state();
  s.pending++;
  return promise.finally(() => {
    s.pending--;
  });
};
