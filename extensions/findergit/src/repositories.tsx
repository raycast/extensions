import { List } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useCallback, useMemo, useState } from "react";
import { RepositoryItem } from "./components/repository-item";
import { FailureView, OldListActions, OldListSection, whyOld } from "./components/states";
import { Repository } from "./lib/documents";
import { trueAt } from "./lib/findergit";
import { Filter, FILTERS, foldersOfNamesakes, matches, sorted } from "./lib/repos";
import { moment, nowSeconds } from "./lib/text";
import { useRepositories } from "./lib/use-repositories";

const isFilter = (value: unknown): value is Filter => typeof value === "string" && Object.hasOwn(FILTERS, value);

export default function Command() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showsPane, setShowsPane] = useCachedState("shows-pane", false);
  const togglePane = useCallback(() => setShowsPane((shown) => !shown), [setShowsPane]);
  const { reading, failure, isLoading, refresh } = useRepositories();

  const folders = useMemo(() => foldersOfNamesakes(reading?.repositories ?? []), [reading]);
  const { waiting, settled, unread } = useMemo(
    () =>
      sorted(
        (reading?.repositories ?? []).filter(
          (repository) => FILTERS[filter].keeps(repository) && matches(repository, search),
        ),
      ),
    [reading, filter, search],
  );
  const found = waiting.length + settled.length + unread.length;
  const isOld = reading !== null && (failure !== null || !reading.live);
  const age = isOld ? `as of ${moment(trueAt(reading), nowSeconds())}` : "";
  // the first row is what ↵ opens: during a search that is a repository, and the age is in the titles
  const showsNotice = isOld && found > 0 && !search.trim();

  const nothing =
    reading?.repositories.length === 0
      ? "Add the folder that holds them to FinderGit's root folders."
      : search
        ? "Try part of a name, a branch or a folder."
        : `None is under “${FILTERS[filter].title}”.`;

  const section = (title: string, repositories: Repository[]) =>
    repositories.length > 0 && (
      <List.Section title={age ? `${title}, ${age}` : title} subtitle={String(repositories.length)}>
        {repositories.map((repository) => (
          <RepositoryItem
            key={repository.path}
            repository={repository}
            folder={folders.get(repository.path)}
            showsPane={showsPane}
            onTogglePane={togglePane}
            onRefresh={refresh}
          />
        ))}
      </List.Section>
    );

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showsPane && found > 0}
      searchBarPlaceholder="Search by name, branch or folder"
      searchText={search}
      onSearchTextChange={setSearch}
      filtering={false}
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={(value) => isFilter(value) && setFilter(value)}>
          {Object.entries(FILTERS).map(([value, { title }]) => (
            <List.Dropdown.Item key={value} title={title} value={value} />
          ))}
        </List.Dropdown>
      }
    >
      {!reading && failure && <FailureView failure={failure} onRefresh={refresh} />}
      {reading && showsNotice && <OldListSection reading={reading} failure={failure} onRefresh={refresh} />}
      {reading && found === 0 && (
        <List.EmptyView
          title={reading.repositories.length === 0 ? "FinderGit Follows No Repositories Yet" : "No Repository Matches"}
          description={isOld ? `${nothing} This list is ${age}. ${whyOld(failure).text}` : nothing}
          actions={<OldListActions failure={failure} onRefresh={refresh} />}
        />
      )}
      {section("Waiting for You", waiting)}
      {section("Nothing Waiting", settled)}
      {section("Not Read Yet", unread)}
    </List>
  );
}
