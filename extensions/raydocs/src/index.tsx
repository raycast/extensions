import LinkItem from "@/components/LinkItem";
import { Link } from "@/types";
import { getHeadings } from "@/utils/headings";
import { getLinks } from "@/utils/links";
import { matchHeadingsToLinks, searchLinks } from "@/utils/search";
import { getLinkAppearance } from "@/utils/sections";
import { showErrorToast } from "@/utils/toasts";
import { useEffect, useMemo, useState } from "react";
import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useCachedPromise, useFrecencySorting } from "@raycast/utils";

const SEARCH_PLACEHOLDER = "Search page titles and headings";

export default function Command(props: LaunchProps<{ arguments: Arguments.Index }>) {
  const [searchText, setSearchText] = useState(props.arguments.search ?? "");
  const [section, setSection] = useState("");
  const { data, isLoading, error, revalidate } = useCachedPromise(getLinks, [], {
    initialData: [],
    onError: () => {
      // Suppress the hook's default failure toast — we decide below whether cached data
      // makes the full-screen error EmptyView (no toast) or the list (toast) the right surface.
    },
  });
  // Headings only widen the search. If they fail to load, title search still works, so the failure is only logged.
  const { data: pages, isLoading: isLoadingHeadings } = useCachedPromise(getHeadings, [], {
    initialData: [],
    onError: () => {},
  });
  const headingsById = useMemo(() => matchHeadingsToLinks(data, pages), [data, pages]);

  const { data: sortedLinks, visitItem } = useFrecencySorting(data);

  const hasCachedData = data.length > 0;

  // Fires once per distinct `error` reference (a new Error instance each failed fetch/revalidate),
  // never on a re-render where `error` is unchanged — so it can't double-fire for one failure.
  // `data` is read from this render's closure rather than listed as a dependency, so it reflects
  // whatever was current at the moment this particular error appeared, not a stale earlier value.
  useEffect(() => {
    if (error && hasCachedData) {
      showErrorToast(error, "Failed to Refresh Documentation");
    }
  }, [error]);

  const renderLink = (link: Link, heading?: string, showSection = false) => (
    <LinkItem
      key={link.id}
      link={link}
      heading={heading}
      showSection={showSection}
      onVisit={visitItem}
      revalidate={revalidate}
    />
  );

  const sections = [
    ...new Set(data.map((link) => link.sectionTitle).filter((title): title is string => Boolean(title))),
  ];

  // A refresh can remove or rename the selected section. Falling back to all sections means the
  // list can't render "No Matching Docs" over valid data.
  const activeSection = sections.includes(section) ? section : "";

  const filteredLinks = activeSection ? sortedLinks.filter((link) => link.sectionTitle === activeSection) : sortedLinks;
  const isSearching = searchText.trim().length > 0;
  const results = isSearching ? searchLinks(filteredLinks, headingsById, searchText) : [];
  const uncategorized = filteredLinks.filter((link) => !link.sectionTitle);
  const visibleSections = sections.filter((title) => filteredLinks.some((link) => link.sectionTitle === title));

  if (error && !hasCachedData) {
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.Warning}
          title="Failed to Load Documentation"
          description="Check your internet connection, then refresh to try again."
          actions={
            <ActionPanel>
              <Action
                title="Refresh Docs"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
              <Action.CopyToClipboard title="Copy Error" content={error.message} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List
      isLoading={isLoading || isLoadingHeadings}
      filtering={false}
      searchBarPlaceholder={SEARCH_PLACEHOLDER}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarAccessory={
        // A saved section could hide the page someone searched for from root search.
        <List.Dropdown tooltip="Filter by Section" storeValue={!props.arguments.search} onChange={setSection}>
          <List.Dropdown.Item title="All Sections" value="" />
          {sections.map((title) => (
            <List.Dropdown.Item key={title} title={title} value={title} icon={getLinkAppearance(title, false)} />
          ))}
        </List.Dropdown>
      }
    >
      {!isLoading && !isLoadingHeadings && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Matching Docs"
          description="Try a different search term or choose a different section."
        />
      )}
      {isSearching ? (
        results.map(({ link, heading }) => renderLink(link, heading, true))
      ) : (
        <>
          {visibleSections.map((title) => (
            <List.Section key={title} title={title}>
              {filteredLinks.filter((link) => link.sectionTitle === title).map((link) => renderLink(link))}
            </List.Section>
          ))}
          {uncategorized.length > 0 && (
            <List.Section title="Uncategorized">{uncategorized.map((link) => renderLink(link))}</List.Section>
          )}
        </>
      )}
    </List>
  );
}
