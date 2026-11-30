import type { List } from "@raycast/api";
import { createElement as h, type ReactNode } from "react";
import { vi } from "vitest";

import { createCacheMock, createLocalStorageMock } from "./raycastStorage";

export function createCommandPreferences() {
  return {
    language1: "en",
    language2: "zh-CHS",
    queryCacheMode: "off" as "off" | "words" | "all",
    aiQueryCacheMode: "off" as "off" | "words" | "all",
    enableAutomaticQuerySelectedText: true,
    enableSelectTargetLanguage: true,
    enableBingTranslate: true,
    enableDeepLTranslate: false,
    enableYoudaoTranslate: false,
    enableYoudaoDictionary: true,
    openAIAPIURL: "",
    openAIModel: "",
    geminiAPIURL: "",
    geminiModel: "",
  };
}

export function createCommandRaycastApiMock(storage: Map<string, string>) {
  const preferences = createCommandPreferences();
  const localStorage = createLocalStorageMock(storage);
  const group = ({ children }: { children?: ReactNode }) => h("div", null, children);
  const action = ({ title, onAction }: { title: string; onAction?: () => void }) =>
    h("button", { onClick: onAction }, title);
  const item = ({ title, actions, accessories }: Pick<List.Item.Props, "title" | "actions" | "accessories">) => {
    const label = typeof title === "string" ? title : title.value;
    const tags = accessories?.flatMap((accessory) => {
      if (!("tag" in accessory) || accessory.tag == null) return [];
      const { tag, tooltip } = accessory;
      const value = String(typeof tag === "object" && "value" in tag ? tag.value : tag);
      return h("span", { key: value, title: tooltip ?? undefined }, value);
    });
    return h("section", { "aria-label": label }, label, tags, actions);
  };
  const ignore = () => null;
  return {
    Action: Object.assign(action, { CopyToClipboard: ignore, OpenInBrowser: ignore, Push: ignore }),
    ActionPanel: Object.assign(group, { Section: group }),
    AI: { Model: {} },
    List: Object.assign(
      ({
        children,
        isLoading,
        searchBarPlaceholder,
        searchText,
        onSearchTextChange,
      }: {
        children: ReactNode;
        isLoading: boolean;
        searchBarPlaceholder: string;
        searchText?: string;
        onSearchTextChange?: (text: string) => void;
      }) =>
        h(
          "div",
          { role: "group", "aria-label": searchBarPlaceholder, "aria-busy": isLoading },
          onSearchTextChange &&
            h("input", {
              value: searchText,
              onChange: (event: { target: HTMLInputElement }) => onSearchTextChange(event.target.value),
            }),
          children,
        ),
      {
        Section: ({ title, children }: { title?: string; children: ReactNode }) =>
          h("section", { "aria-label": title }, children),
        EmptyView: ignore,
        Item: Object.assign(item, { Detail: ignore }),
      },
    ),
    Cache: createCacheMock(),
    Color: {},
    Icon: {},
    Keyboard: { Shortcut: { Common: {} } },
    LocalStorage: { ...localStorage, getItem: vi.fn(localStorage.getItem) },
    Detail: ignore,
    open: vi.fn(),
    openCommandPreferences: vi.fn(),
    openExtensionPreferences: vi.fn(),
    showToast: vi.fn(),
    Toast: { Style: { Success: "success", Failure: "failure" } },
    getApplications: async () => [],
    getPreferenceValues: () => preferences,
    environment: { isDevelopment: false, extensionName: "easydict", launchType: "userInitiated", commandMode: "view" },
    getSelectedText: vi.fn(),
    launchCommand: vi.fn(),
    LaunchType: { UserInitiated: "userInitiated" },
    showHUD: vi.fn(),
  };
}
