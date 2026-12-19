// @vitest-environment jsdom

import { getSelectedText, LaunchType, LocalStorage } from "@raycast/api";
import type * as raycastUtils from "@raycast/utils";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TranslationContent } from "@/core/content/types";
import { LanguageDetectType, TranslationType } from "@/core/results/kinds";
import type { QueryInput } from "@/core/results/types";
import { getLastQuery, setLastQuery } from "@/features/search/lastQuery";
import { getBuiltinProviderKey } from "@/providers/catalog";
import {
  AI_PROVIDER_STORAGE_KEY,
  createEmptyAIProviderState,
  saveAIProviderState,
} from "@/providers/profiles/repository";
import type { BuiltinEnabledOverrides, StoredAIProviderState } from "@/providers/profiles/types";
import type * as providerRegistry from "@/providers/registry";
import { createDeferred } from "@/test-support/deferred";
import type { createQueryProviders } from "@/test-support/queryProviders";

import Easydict from "./easydict";
import ManageProviders from "./manage-providers";

const provider = vi.hoisted(() => ({ requests: [] as ReturnType<typeof createQueryProviders>["translationRequests"] }));
const storage = vi.hoisted(() => new Map<string, string>());

vi.mock("@/providers/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof providerRegistry>();
  const { createQueryProviders } = await import("@/test-support/queryProviders");
  const providers = createQueryProviders();
  provider.requests = providers.translationRequests;
  return {
    resolveProviderServices: (state?: StoredAIProviderState) => ({
      dictionaryServices: [],
      translationServices: actual.resolveProviderServices(state).translationServices.map((service) => ({
        ...service,
        createProvider: providers.translationService({ type: service.type }).createProvider,
      })),
    }),
  };
});

vi.mock("@/core/detect", () => ({
  detectLanguage: async () => ({ type: LanguageDetectType.Bing, language: "en", confirmed: true }),
}));

vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof raycastUtils>()),
  useLocalStorage: () => ({ isLoading: true }),
}));

vi.mock("@raycast/api", async () => {
  const { createCommandRaycastApiMock } = await import("@/test-support/raycastCommand");
  return createCommandRaycastApiMock(storage);
});

const bingKey = getBuiltinProviderKey("translation", TranslationType.Bing);
const youdaoKey = getBuiltinProviderKey("translation", TranslationType.Youdao);

function saveBuiltinSettings(builtinEnabled: BuiltinEnabledOverrides) {
  return saveAIProviderState({ ...createEmptyAIProviderState(), builtinEnabled });
}

function holdProviderConfiguration() {
  const read = createDeferred<string | undefined>();
  vi.mocked(LocalStorage.getItem).mockImplementation(async (key) =>
    key === AI_PROVIDER_STORAGE_KEY ? read.promise : storage.get(key),
  );
  return () => {
    vi.mocked(LocalStorage.getItem).mockReset();
    read.resolve(storage.get(AI_PROVIDER_STORAGE_KEY));
  };
}

function searchWord(queryText: string) {
  return render(createElement(Easydict, { arguments: { queryText }, launchType: LaunchType.UserInitiated }));
}

async function completeTranslation(index: number) {
  await act(async () => {
    const { query, resolve } = provider.requests[index];
    const content: TranslationContent = { kind: "translation", query, paragraphs: ["Translation"] };
    resolve(content);
  });
}

function expectTranslation(index: number, query: Pick<QueryInput, "word" | "toLanguage">) {
  return waitFor(() => {
    expect(provider.requests[index]?.query).toMatchObject(query);
  });
}

function translationResults(type: TranslationType) {
  return within(screen.getByRole("region", { name: (name) => name.startsWith(type) }));
}

async function providerActions(type: TranslationType) {
  return within(await screen.findByRole("region", { name: type }));
}

beforeEach(() => {
  vi.resetAllMocks();
  provider.requests.length = 0;
  storage.clear();
  setLastQuery("");
});

afterEach(cleanup);

describe("Search Word provider startup", () => {
  it.each([TranslationType.DeepL, TranslationType.Youdao])(
    "shows a standalone %s result when enabled only in Manage Providers",
    async (type) => {
      await saveBuiltinSettings({ [bingKey]: false, [getBuiltinProviderKey("translation", type)]: true });
      searchWord("sample sentence");
      await expectTranslation(0, { word: "sample sentence", toLanguage: "zh-CHS" });
      await completeTranslation(0);

      expect(translationResults(type).getByText("Translation")).toBeTruthy();
    },
  );

  it("keeps the search empty if the user clears the launch text while providers load", async () => {
    setLastQuery("previous");
    const finishLoading = holdProviderConfiguration();
    searchWord("original");
    const input = screen.getByRole<HTMLInputElement>("textbox");
    expect(input.value).toBe("original");
    fireEvent.change(input, { target: { value: "" } });

    await act(async () => finishLoading());

    expect(input.value).toBe("");
    expect(provider.requests).toHaveLength(0);
    expect(getLastQuery()).toBeUndefined();
  });

  it("keeps edits made while providers and the launch selection are still loading", async () => {
    await saveBuiltinSettings({ [youdaoKey]: false });
    const selection = createDeferred<string>();
    vi.mocked(getSelectedText).mockReturnValueOnce(selection.promise);
    const finishLoading = holdProviderConfiguration();
    searchWord("");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "typed" } });

    await act(async () => finishLoading());
    await expectTranslation(0, { word: "typed", toLanguage: "zh-CHS" });
    await act(async () => selection.resolve("previous selection"));
    expect(provider.requests).toHaveLength(1);
    expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("typed");
  });
});

describe("Manage Providers built-in overrides", () => {
  it("honors a disabled built-in from startup and restores its default without resetting other providers", async () => {
    await saveBuiltinSettings({ [youdaoKey]: false });

    const manage = render(createElement(ManageProviders));
    const bing = await providerActions(TranslationType.Bing);
    expect(bing.getByText("Enabled")).toBeTruthy();
    fireEvent.click(bing.getByRole("button", { name: "Disable Provider" }));
    await bing.findByRole("button", { name: "Enable Provider" });
    expect(bing.getByText("Disabled*")).toBeTruthy();
    manage.unmount();

    const finishLoading = holdProviderConfiguration();
    const search = searchWord("house");
    await act(async () => {});
    expect(provider.requests).toHaveLength(0);
    await act(async () => finishLoading());
    await screen.findByRole("group", { name: "Search word or translate text...", busy: false });
    expect(provider.requests).toHaveLength(0);
    search.unmount();

    const reopened = render(createElement(ManageProviders));
    const savedBing = await providerActions(TranslationType.Bing);
    fireEvent.click(savedBing.getByRole("button", { name: "Follow Extension Settings" }));
    await savedBing.findByRole("button", { name: "Disable Provider" });
    expect(savedBing.getByText("Enabled")).toBeTruthy();
    const youdao = await providerActions(TranslationType.Youdao);
    expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Follow Extension Settings" })).toBeTruthy();
    reopened.unmount();

    searchWord("house");
    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
    await completeTranslation(0);
    expect(translationResults(TranslationType.Bing).getByText("Translation")).toBeTruthy();
    expect(provider.requests).toHaveLength(1);
  });

  it("drops the redundant override when toggling a default-enabled provider off and back on", async () => {
    render(createElement(ManageProviders));
    const bing = await providerActions(TranslationType.Bing);
    expect(bing.getByText("Enabled")).toBeTruthy();
    expect(bing.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(bing.getByRole("button", { name: "Disable Provider" }));
    await bing.findByRole("button", { name: "Enable Provider" });
    expect(bing.getByText("Disabled*")).toBeTruthy();
    expect(bing.getByRole("button", { name: "Follow Extension Settings" })).toBeTruthy();

    fireEvent.click(bing.getByRole("button", { name: "Enable Provider" }));
    await bing.findByRole("button", { name: "Disable Provider" });
    expect(bing.getByText("Enabled")).toBeTruthy();
    expect(bing.queryByText("Enabled*")).toBeNull();
    expect(bing.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();
  });

  it("supports promoting, restoring, and disabling a supplement-enabled provider", async () => {
    render(createElement(ManageProviders));
    const youdao = await providerActions(TranslationType.Youdao);
    expect(youdao.getByText("Enabled via Youdao Dictionary")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Disable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Enable Provider" }));
    await youdao.findByRole("button", { name: "Follow Extension Settings" });
    expect(youdao.getByText("Enabled*")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Disable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Enable Provider" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Follow Extension Settings" }));
    await youdao.findByText("Enabled via Youdao Dictionary");
    expect(youdao.queryByRole("button", { name: "Follow Extension Settings" })).toBeNull();

    fireEvent.click(youdao.getByRole("button", { name: "Disable Provider" }));
    await youdao.findByRole("button", { name: "Follow Extension Settings" });
    expect(youdao.getByText("Disabled*")).toBeTruthy();
    expect(youdao.getByRole("button", { name: "Enable Provider" })).toBeTruthy();
    expect(youdao.queryByRole("button", { name: "Disable Provider" })).toBeNull();
  });
});
