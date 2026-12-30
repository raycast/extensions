import { describe, it, expect, vi, beforeEach } from "vitest";
import { ReactElement } from "react";

const { useCachedPromise } = vi.hoisted(() => ({ useCachedPromise: vi.fn() }));

// The command is called as a function, so React's hooks are reduced to their
// first-render behaviour.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (initial: unknown) => [initial, vi.fn()],
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: () => {},
  useCallback: (fn: unknown) => fn,
  useMemo: (fn: () => unknown) => fn(),
}));
vi.mock("@raycast/utils", () => ({
  useCachedPromise,
  showFailureToast: vi.fn(),
}));
vi.mock("@raycast/api", () => ({
  Action: { OpenInBrowser: "Action.OpenInBrowser" },
  ActionPanel: "ActionPanel",
  Color: {},
  Icon: {},
  List: Object.assign(() => null, { EmptyView: "List.EmptyView" }),
  getPreferenceValues: () => ({ maxArticles: "10" }),
}));
vi.mock("../components/ArticleListItem", () => ({ ArticleListItem: "Row" }));

import Command from "../search-news";

type Launch = Parameters<typeof Command>[0];
const launch = (launchContext?: { query?: string }) =>
  Command({ launchContext } as Launch) as ReactElement<{ searchText: string }>;

beforeEach(() => {
  useCachedPromise.mockReset();
  useCachedPromise.mockReturnValue({ data: [], isLoading: false });
});

describe("opening Search News", () => {
  it("starts from the topic the widget hands over", () => {
    expect(launch({ query: "Cinema" }).props.searchText).toBe("Cinema");
    expect(useCachedPromise.mock.calls[0][1]).toEqual(["Cinema", 10]);
  });

  it("starts empty when opened the usual way", () => {
    expect(launch().props.searchText).toBe("");
  });
});
