import { ReactNode } from "react";
import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { VolumeItem } from "../types/google-books.dt";
import { getBookLink, getCategory, getISBN, getLargeCover } from "../utils/books";
import { FACETS, facetQuery } from "../utils/facets";
import { BookDetail } from "../views/BookDetail";
import { BookCover } from "../views/BookCover";
import type { ViewMode } from "../types/view-mode";

export function BookActionSections({
  item,
  showDetail,
  toggleDetail,
  viewMode,
  onViewModeChange,
  onClearSearch,
  renderSearch,
}: {
  item: VolumeItem;
  showDetail?: boolean;
  toggleDetail?: () => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onClearSearch: () => void;
  renderSearch: (query: string) => ReactNode;
}) {
  const hasCover = !!getLargeCover(item);
  const isbn = getISBN(item);
  const authorNames = item.volumeInfo?.authors ?? [];
  const authors = authorNames.join(", ");
  const publisher = item.volumeInfo?.publisher;
  const category = getCategory(item);
  const link = getBookLink(item);

  return (
    <>
      <ActionPanel.Section>
        {link && <Action.OpenInBrowser url={link} />}
        <Action.Push icon={Icon.Text} title="View Book Description" target={<BookDetail item={item} />} />
        {hasCover && <Action.Push icon={Icon.Image} title="View Book Cover" target={<BookCover item={item} />} />}
      </ActionPanel.Section>
      <ActionPanel.Section title="Find More">
        {authorNames.length === 1 && (
          <Action.Push
            icon={FACETS.inauthor.icon}
            title={`More by ${authorNames[0]}`}
            target={renderSearch(facetQuery("inauthor", authorNames[0]))}
          />
        )}
        {authorNames.length > 1 && (
          <ActionPanel.Submenu icon={FACETS.inauthor.icon} title="More by Author">
            {authorNames.map((name) => (
              <Action.Push key={name} title={name} target={renderSearch(facetQuery("inauthor", name))} />
            ))}
          </ActionPanel.Submenu>
        )}
        {publisher && (
          <Action.Push
            icon={FACETS.inpublisher.icon}
            title={`More from ${publisher}`}
            target={renderSearch(facetQuery("inpublisher", publisher))}
          />
        )}
        {category && (
          <Action.Push
            icon={FACETS.subject.icon}
            title={`More in ${category}`}
            target={renderSearch(facetQuery("subject", category))}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="Copy">
        {link && (
          <Action.CopyToClipboard
            icon={Icon.Link}
            shortcut={Keyboard.Shortcut.Common.Copy}
            title="Copy Link"
            content={link}
          />
        )}
        {authors && (
          <Action.CopyToClipboard
            icon={Icon.Person}
            title="Copy Author"
            content={authors}
            shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
          />
        )}
        {isbn && (
          <Action.CopyToClipboard
            icon={Icon.BarCode}
            // eslint-disable-next-line @raycast/prefer-title-case
            title="Copy ISBN"
            content={isbn}
            shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section title="View">
        {toggleDetail && (
          <Action
            icon={Icon.AppWindowSidebarRight}
            title={showDetail ? "Hide Sidebar" : "Show Sidebar"}
            onAction={toggleDetail}
            shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
          />
        )}
        {viewMode !== "list" && (
          <Action
            icon={Icon.List}
            title="View Book List"
            shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
            onAction={() => onViewModeChange("list")}
          />
        )}
        {viewMode !== "grid" && (
          <Action
            icon={Icon.AppWindowGrid3x3}
            title="Show Book Covers"
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            onAction={() => onViewModeChange("grid")}
          />
        )}
        {viewMode !== "categorized-grid" && (
          <Action
            icon={Icon.AppWindowGrid3x3}
            title="Show Book Covers (Sorted)"
            shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
            onAction={() => onViewModeChange("categorized-grid")}
          />
        )}
        <Action
          icon={Icon.XMarkCircle}
          title="Clear Search"
          onAction={onClearSearch}
          shortcut={{ modifiers: ["cmd", "shift"], key: "x" }}
        />
      </ActionPanel.Section>
    </>
  );
}
