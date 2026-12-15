import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { Azure } from "./azure/http.ts";
import { repositoryInventory } from "./azure/repositories.ts";
import { configure } from "./config.ts";
import { useFavoriteRepositories } from "./hooks/use-favorite-repositories.ts";

export default function FavoriteRepositories() {
  const { favorites, loading, ready, problem, toggle, reload } = useFavoriteRepositories();
  const { data, error, isLoading, revalidate } = usePromise(
    async () => {
      const { pat, ...config } = configure(getPreferenceValues<Preferences>());
      return repositoryInventory(new Azure(config, pat));
    },
    [],
    { onError: () => {} },
  );
  const repositories = error ? [] : (data?.repositories ?? []);
  const notes = [...(error ? [error.message] : (data?.notes ?? [])), ...(problem ? [problem] : [])];
  const refresh = (
    <Action
      title="Reload Repositories and Favorites"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={async () => {
        await Promise.all([revalidate(), reload()]);
      }}
    />
  );
  return (
    <List searchBarPlaceholder="Search repositories and projects" isLoading={isLoading || loading}>
      <List.EmptyView
        icon={Icon.Code}
        title={notes.length ? "Repositories Unavailable" : "No Repositories Found"}
        description={notes.join("\n") || "No accessible repositories were found in the configured projects."}
        actions={<ActionPanel>{refresh}</ActionPanel>}
      />
      {repositories.length > 0 && (
        <List.Section title="Manage Favorite Repositories">
          {repositories.map((repository) => (
            <List.Item
              key={repository.id}
              id={repository.id}
              title={`${favorites.includes(repository.id) ? "⭐ " : ""}${repository.name}`}
              subtitle={repository.project}
              keywords={[repository.name, repository.project]}
              actions={
                <ActionPanel>
                  {ready && (
                    <Action
                      title={favorites.includes(repository.id) ? "Unfavorite Repository" : "Favorite Repository"}
                      icon={Icon.Star}
                      onAction={() => toggle(repository.id)}
                    />
                  )}
                  {refresh}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
      {notes.length > 0 && (
        <List.Section title="Repository Access and Favorites">
          {notes.map((note) => (
            <List.Item
              key={note}
              title={note}
              icon={Icon.ExclamationMark}
              actions={<ActionPanel>{refresh}</ActionPanel>}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
