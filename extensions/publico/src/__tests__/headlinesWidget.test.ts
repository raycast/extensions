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
  Action: { OpenInBrowser: "Action.OpenInBrowser" },
  ActionPanel: "ActionPanel",
  Color: {},
  Icon: { ArrowClockwise: "arrow-clockwise", List: "list" },
  LaunchType: { UserInitiated: "userInitiated" },
  Widget: { List: "Widget.List", EmptyState: "Widget.EmptyState" },
}));

vi.mock("../api/client", () => ({}));

import { HeadlinesWidget } from "../components/HeadlinesWidget";
import { resolveWidgetFeed } from "../widgetFeeds";

type Props = {
  title?: string;
  onAction?: () => unknown;
  actions?: ReactElement<{ children: ReactNode }>;
};

function cardActions(): Props[] {
  const card = HeadlinesWidget({
    feed: resolveWidgetFeed("desporto"),
  }) as ReactElement<Props>;
  const children = card.props.actions?.props.children;
  return [children]
    .flat()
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
