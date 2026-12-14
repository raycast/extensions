// @vitest-environment jsdom

import { getSelectedText, launchCommand, LaunchType, LocalStorage, showHUD } from "@raycast/api";
import type * as raycastUtils from "@raycast/utils";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { myPreferences } from "@/consts";
import type { TranslationContent } from "@/core/content/types";
import { LanguageDetectType, TranslationType } from "@/core/results/kinds";
import type { QueryInput } from "@/core/results/types";
import { setLastQuery } from "@/features/search/lastQuery";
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
import command from "./search-selected-text";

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

function renderLastLaunch() {
  const launch = vi.mocked(launchCommand).mock.lastCall?.[0];
  if (launch?.name !== "easydict") throw new Error("Search Word was not launched");
  const queryText = launch.arguments?.queryText;
  return render(
    createElement(Easydict, {
      arguments: { queryText: typeof queryText === "string" ? queryText : "" },
      launchType: LaunchType.UserInitiated,
      launchContext: launch.context ?? undefined,
    }),
  );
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

beforeEach(async () => {
  vi.resetAllMocks();
  myPreferences.queryCacheMode = "off";
  provider.requests.length = 0;
  storage.clear();
  // Isolate Bing as the sole active translation provider for Search Selected Text tests.
  await saveBuiltinSettings({ [youdaoKey]: false });
  setLastQuery("");
});

afterEach(cleanup);

describe("Search Selected Text", () => {
  it("restores the manually selected target without applying it to the next selection", async () => {
    setLastQuery("previous");
    vi.mocked(getSelectedText).mockResolvedValue("  house \n");
    await command();
    const first = renderLastLaunch();
    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
    await completeTranslation(0);

    fireEvent.click(screen.getByRole("button", { name: "Japanese" }));
    await expectTranslation(1, { word: "house", toLanguage: "ja" });
    first.unmount();

    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));
    await command();
    const reopened = renderLastLaunch();
    await expectTranslation(2, { word: "house", toLanguage: "ja" });
    reopened.unmount();

    vi.mocked(getSelectedText).mockResolvedValue("garden");
    await command();
    renderLastLaunch();
    await expectTranslation(3, { word: "garden", toLanguage: "zh-CHS" });
  });

  it("reopens the last search when nothing is selected", async () => {
    setLastQuery("house");
    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));

    await command();
    renderLastLaunch();

    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
  });

  it("reopens a displayed launch text that is still waiting for providers", async () => {
    setLastQuery("previous");
    const finishLoading = holdProviderConfiguration();
    const search = searchWord("original");

    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));
    await command();

    expect(launchCommand).toHaveBeenCalledWith(
      expect.objectContaining({ context: { initialQuery: { text: "original" } } }),
    );

    await act(async () => finishLoading());
    search.unmount();
  });

  it("opens an empty search without taking a second selection when the last search was cleared", async () => {
    setLastQuery("house");
    setLastQuery("");
    vi.mocked(getSelectedText).mockResolvedValueOnce("   ").mockResolvedValue("another selection");

    await command();
    await act(async () => {
      renderLastLaunch();
    });

    expect(getSelectedText).toHaveBeenCalledTimes(1);
    expect(provider.requests).toHaveLength(0);
  });

  it("shows a HUD when Search Word cannot be launched", async () => {
    vi.mocked(getSelectedText).mockResolvedValue("house");
    vi.mocked(launchCommand).mockRejectedValue(new Error("launch failed"));

    await command();

    expect(showHUD).toHaveBeenCalledWith("⚠️ Failed to query Easy Dictionary");
  });

  it.each([
    { queryText: "  argument  ", fallbackText: "fallback", word: "argument", selectionReads: 0 },
    { queryText: "", fallbackText: "  fallback  ", word: "fallback", selectionReads: 0 },
    { queryText: "   ", fallbackText: "  fallback  ", word: "fallback", selectionReads: 0 },
    { queryText: "", fallbackText: undefined, word: "selected", selectionReads: 1 },
  ])("looks up $word for a regular Search Word launch", async ({ queryText, fallbackText, word, selectionReads }) => {
    vi.mocked(getSelectedText).mockResolvedValue("  selected  ");

    render(createElement(Easydict, { arguments: { queryText }, fallbackText, launchType: LaunchType.UserInitiated }));

    await expectTranslation(0, { word, toLanguage: "zh-CHS" });
    expect(getSelectedText).toHaveBeenCalledTimes(selectionReads);
  });

  it("clears the stored last query when Clear Query Cache is clicked", async () => {
    myPreferences.queryCacheMode = "words";
    const search = searchWord("house");
    await expectTranslation(0, { word: "house", toLanguage: "zh-CHS" });
    await completeTranslation(0);

    fireEvent.click(screen.getByRole("button", { name: "Clear Query Cache" }));
    search.unmount();

    vi.mocked(getSelectedText).mockRejectedValue(new Error("Unable to get selected text"));
    await command();
    await act(async () => {
      renderLastLaunch();
    });

    expect(launchCommand).toHaveBeenCalledWith(expect.objectContaining({ context: { initialQuery: { text: "" } } }));
    expect(provider.requests).toHaveLength(1);
  });
});
