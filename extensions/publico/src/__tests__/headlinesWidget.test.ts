import { describe, it, expect, vi, beforeEach } from "vitest";
import { isValidElement, ReactElement, ReactNode } from "react";

const { useCachedPromise, revalidate } = vi.hoisted(() => ({
  useCachedPromise: vi.fn(),
  revalidate: vi.fn(async () => {}),
}));

vi.mock("@raycast/utils", () => ({ useCachedPromise }));

// Plain strings stand in for Raycast's components: the widget is called as a
// function and the returned element tree is read, so nothing is rendered.
vi.mock("@raycast/api", () => ({
  Action: {
    OpenInBrowser: "Action.OpenInBrowser",
    CopyToClipboard: "Action.CopyToClipboard",
  },
  ActionPanel: "ActionPanel",
  Color: {},
  Icon: { ArrowClockwise: "arrow-clockwise", List: "list" },
  LaunchType: { UserInitiated: "userInitiated" },
  Widget: {
    List: Object.assign(() => null, { Item: "Widget.List.Item" }),
    EmptyState: "Widget.EmptyState",
  },
}));

vi.mock("../api/client", () => ({}));

import { HeadlinesWidget } from "../components/HeadlinesWidget";
import { formatDate } from "../utils/formatDate";
import {
  resolveTopicFeed,
  resolveWidgetFeed,
  WidgetFeed,
} from "../widgetFeeds";

type RowProps = { accessories: { text: string; tooltip?: string }[] };

type Props = {
  title?: string;
  onAction?: () => unknown;
  actions?: ReactElement<{ children: ReactNode }>;
};

function cardActions(
  feed: WidgetFeed = resolveWidgetFeed("desporto"),
): Props[] {
  const card = HeadlinesWidget({ feed }) as ReactElement<Props>;
  const children = card.props.actions?.props.children;
  return [children]
    .flat(2)
    .filter((child) => isValidElement<Props>(child))
    .map((child) => (child as ReactElement<Props>).props);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("HeadlinesWidget card actions", () => {
  it("offers Retry first after a failed load, and it reloads the feed", async () => {
    useCachedPromise.mockReturnValue({
      data: undefined,
      error: new Error("offline"),
      isLoading: false,
      revalidate,
    });
    const [first] = cardActions();
    expect(first.title).toBe("Retry");
    await first.onAction?.();
    expect(revalidate).toHaveBeenCalledTimes(1);
  });

  it("does not offer Retry when the feed loaded", () => {
    useCachedPromise.mockReturnValue({
      data: [],
      error: undefined,
      isLoading: false,
      revalidate,
    });
    expect(cardActions().map((action) => action.title)).not.toContain("Retry");
  });
});

describe("HeadlinesWidget rows", () => {
  function firstRow(article: Record<string, unknown>): RowProps {
    useCachedPromise.mockReturnValue({
      data: [article],
      error: undefined,
      isLoading: false,
      revalidate,
    });
    const card = HeadlinesWidget({
      feed: resolveWidgetFeed("desporto"),
    }) as ReactElement<{ children: ReactNode[] }>;
    const row = card.props.children
      .flat()
      .filter((child) => isValidElement<RowProps>(child))
      .find((child) => child.type === "Widget.List.Item");
    return (row as ReactElement<RowProps>).props;
  }

  const article = { id: 1, titulo: "Título", url: "/2023/12/05/a" };

  it("shows the full date and time when the age is hovered", () => {
    const time = "2023-12-05T12:30:00";
    const [age] = firstRow({ ...article, data: time }).accessories;
    expect(age).toEqual({ text: "05/12/23", tooltip: formatDate(time) });
    expect(age.tooltip).toMatch(/2023/);
  });

  it("shows no age when the article has no usable date", () => {
    const row = firstRow({ ...article, data: "0001-01-01T00:00:00" });
    expect(row.accessories).toEqual([]);
  });
});

describe("HeadlinesWidget for a topic", () => {
  const load = (data: unknown[], isLoading = false) =>
    useCachedPromise.mockReturnValue({
      data,
      error: undefined,
      isLoading,
      revalidate,
    });
  const titles = () =>
    cardActions(resolveTopicFeed("Cinemma")).map((action) => action.title);

  it("puts the publico.pt search first when there is no such topic", () => {
    // Clicking a card runs its first action.
    load([]);
    expect(titles()).toEqual(["Search on Público.pt", "Open Search News"]);
  });

  it("puts Search News first when the topic has headlines", () => {
    load([{ id: 1, titulo: "Título", url: "/2026/12/12/a" }]);
    expect(titles()).toEqual(["Open Search News", "Search on Público.pt"]);
  });
});
