import { describe, it, expect, vi } from "vitest";
import { Children, isValidElement, ReactElement, ReactNode } from "react";

const { getPreferenceValues } = vi.hoisted(() => ({
  getPreferenceValues: vi.fn(),
}));

vi.mock("@raycast/utils", () => ({ usePromise: vi.fn() }));
vi.mock("@raycast/api", () => {
  const Label = "Label";
  const TagList = Object.assign(() => null, { Item: "Tag" });
  const Metadata = Object.assign(() => null, { Label, TagList });
  const Detail = Object.assign(() => null, { Metadata });
  return {
    Action: Object.assign(() => null, {
      OpenInBrowser: "OpenInBrowser",
      CopyToClipboard: "CopyToClipboard",
      Push: "Push",
    }),
    ActionPanel: "ActionPanel",
    Color: {},
    Detail: "Detail",
    Icon: {},
    List: { Item: Object.assign(() => null, { Detail }) },
    getPreferenceValues,
  };
});

import { ArticleListItem } from "../components/ArticleListItem";

function actionTitles(openArticlesIn?: string): string[] {
  getPreferenceValues.mockReturnValue({ openArticlesIn });
  const { type: Row } = ArticleListItem as unknown as {
    type: (props: object) => ReactElement<{
      actions: ReactElement<{ children: ReactNode }>;
    }>;
  };
  const row = Row({
    article: { id: 1, titulo: "Título", url: "/2026/12/12/a-1" },
    onRefresh: () => {},
  });
  return Children.toArray(row.props.actions.props.children)
    .filter((child) => isValidElement<{ title: string }>(child))
    .map((child) => (child as ReactElement<{ title: string }>).props.title);
}

describe("article actions", () => {
  // Raycast runs the first action on Enter and the second on Cmd Enter.
  it("reads on Enter by default, and opens the browser on Cmd Enter", () => {
    const readFirst = [
      "Read Article",
      "Open in Browser",
      "Copy URL",
      "Copy Title",
      "Refresh",
    ];
    expect(actionTitles("raycast")).toEqual(readFirst);
    expect(actionTitles(undefined)).toEqual(readFirst);
  });

  it("swaps the two when the user opens articles in the browser", () => {
    expect(actionTitles("browser").slice(0, 3)).toEqual([
      "Open in Browser",
      "Read Article",
      "Copy URL",
    ]);
  });
});
