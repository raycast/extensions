import type { List } from "@raycast/api";

import { type ConnectionErrorKind, MetrixError } from "./metrix";

export interface QuerySnapshot<T = unknown> {
  isLoading: boolean;
  error?: Error;
  data?: T;
}

export interface EmptyViewCopy {
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  noMatchTitle: string;
  noMatchDescription: string;
  fallbackErrorTitle: string;
  fallbackErrorDescription: string;
}

export type AsyncListStatus =
  | { status: "loading" }
  | { status: "error"; error: Error }
  | { status: "empty" }
  | { status: "ready"; itemCount: number };

export type DetailLoadState<T> =
  | { status: "idle" }
  | { status: "loading"; data?: T }
  | { status: "error"; error: Error }
  | { status: "ready"; data: T };

const DEFAULT_DASHBOARD_COPY: EmptyViewCopy = {
  loadingTitle: "Loading Dashboards…",
  emptyTitle: "No Dashboards Installed",
  emptyDescription: "Open Metrix.Bar to install a dashboard, then refresh this list.",
  noMatchTitle: "No Matching Dashboards",
  noMatchDescription: "Try another name, title, group, or dashboard ID.",
  fallbackErrorTitle: "Could Not Load Dashboards",
  fallbackErrorDescription: "Refresh dashboards and try again.",
};

const errorTitles: Record<ConnectionErrorKind, string> = {
  configuration: "Check Connection Preferences",
  authentication: "Authentication Failed",
  subscription: "Metrix.Bar Plus Required",
  account: "Check Metrix.Bar Account",
  conflict: "Action Unavailable",
  not_found: "Item Not Found",
  rate_limit: "Rate Limit Exceeded",
  unavailable: "Could Not Connect to Metrix.Bar",
  timeout: "Connection Timed Out",
  response: "Could Not Load Data",
};

export function safeErrorMessage(error: unknown, fallback: string): string {
  return error instanceof MetrixError ? error.message : fallback;
}

export function resolveListStatus(state: QuerySnapshot, itemCount: number): AsyncListStatus {
  if (state.isLoading) return { status: "loading" };
  if (state.error) return { status: "error", error: state.error };
  return itemCount > 0 ? { status: "ready", itemCount } : { status: "empty" };
}

export function resolveDetailState<T>(
  state: QuerySnapshot<T>,
  options: { active: boolean; matches?: (data: T) => boolean },
): DetailLoadState<T> {
  if (!options.active) return { status: "idle" };
  const matchingData =
    state.data !== undefined && (!options.matches || options.matches(state.data)) ? state.data : undefined;
  if (state.isLoading) {
    return matchingData !== undefined ? { status: "loading", data: matchingData } : { status: "loading" };
  }
  if (state.error) {
    return { status: "error", error: state.error };
  }
  if (matchingData !== undefined) {
    return { status: "ready", data: matchingData };
  }
  return { status: "loading" };
}

export function getEmptyView(
  listStatus: AsyncListStatus,
  copy: Partial<EmptyViewCopy> = {},
): Pick<List.EmptyView.Props, "title" | "description"> {
  const text: EmptyViewCopy = { ...DEFAULT_DASHBOARD_COPY, ...copy };
  switch (listStatus.status) {
    case "loading":
      return { title: text.loadingTitle };
    case "error": {
      if (listStatus.error instanceof MetrixError) {
        const title =
          listStatus.error.kind === "response" ? text.fallbackErrorTitle : errorTitles[listStatus.error.kind];
        return { title, description: listStatus.error.message };
      }
      return { title: text.fallbackErrorTitle, description: text.fallbackErrorDescription };
    }
    case "ready":
      return { title: text.noMatchTitle, description: text.noMatchDescription };
    case "empty":
      return { title: text.emptyTitle, description: text.emptyDescription };
  }
}
