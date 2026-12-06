// Minimal stand-in so modules that import @raycast/api can load under Vitest.
const store = new Map<string, string>();

export const LocalStorage = {
  getItem: async (key: string) => store.get(key),
  setItem: async (key: string, value: string) => {
    store.set(key, value);
  },
  removeItem: async (key: string) => {
    store.delete(key);
  },
};

export const Clipboard = { read: async () => ({ text: "" }), copy: async () => undefined };
export const Icon = new Proxy({}, { get: (_, key) => String(key) });
export const Alert = { ActionStyle: { Destructive: "destructive", Default: "default", Cancel: "cancel" } };
export const Toast = { Style: { Failure: "failure", Success: "success", Animated: "animated" } };
export const confirmAlert = async () => true;
export const showHUD = async () => undefined;
export const showToast = async () => undefined;
export const showInFinder = async () => undefined;
export const open = async () => undefined;
export const trash = async () => undefined;
export const getPreferenceValues = () => ({});

export const environment = {
  supportPath: `${process.env.TMPDIR ?? "/tmp"}/filekit-test-support`,
  launchType: "userInitiated",
  canAccess: () => false,
  extensionName: "filekit",
  ownerOrAuthorName: "test",
  commandName: "test",
  // createDeeplink reads ../package.json from here.
  assetsPath: new URL("../../assets", import.meta.url).pathname,
  raycastVersion: "1.0.0",
  isDevelopment: true,
  appearance: "dark",
  textSize: "medium",
};
export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
export const AI = { ask: async () => "" };

// UI stand-ins for render tests: every component renders its children; any sub-component
// (List.Item, Form.TextField, Detail.Metadata.Label…) is another such component.
import { createElement, Fragment, type ReactNode } from "react";

function component(): unknown {
  const cache = new Map<PropertyKey, unknown>();
  const render = (props: { children?: ReactNode }) => createElement(Fragment, null, props?.children ?? null);
  return new Proxy(render, {
    get: (target, key) => {
      if (key in target) return (target as unknown as Record<PropertyKey, unknown>)[key];
      // Only capitalized names are sub-components (List.Item, Color.Red); React's own lookups ($$typeof…) get nothing.
      if (typeof key !== "string" || !/^[A-Z]/.test(key)) return undefined;
      if (!cache.has(key)) cache.set(key, component());
      return cache.get(key);
    },
  });
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const List: any = component();
export const Form: any = component();
export const Detail: any = component();
export const ActionPanel: any = component();
export const Action: any = component();
export const Grid: any = component();
export const Color: any = component();
export const Image: any = component();
export const Keyboard: any = component();
export const useNavigation = () => ({ push: () => undefined, pop: () => undefined });
export const getApplications = async () => [];
export const getSelectedFinderItems = async () => [];
export const launchCommand = async () => undefined;
export const openExtensionPreferences = async () => undefined;
export const openCommandPreferences = async () => undefined;
