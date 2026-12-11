import { Action, ActionPanel, Icon, LaunchType, List, Toast, launchCommand, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import { copyText, quoteMarkdown, type Quote } from "./quotes";
import { readFavorites, removeFavorite } from "./storage";

export default function BrowseFavoriteQuotes() {
  const [favorites, setFavorites] = useState<Quote[]>();
  const [error, setError] = useState(false);

  async function load() {
    setError(false);
    try {
      setFavorites(await readFavorites());
    } catch {
      setError(true);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function remove(quote: Quote) {
    try {
      await removeFavorite(quote);
      setFavorites((items) => items?.filter(({ id }) => id !== quote.id));
      await showToast({ style: Toast.Style.Success, title: "Removed from Favorites" });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not remove from Favorites" });
    }
  }

  return (
    <List isLoading={favorites === undefined && !error} isShowingDetail={Boolean(favorites?.length)}>
      <List.EmptyView
        icon={error ? Icon.ExclamationMark : Icon.Star}
        title={error ? "Could Not Load Favorites" : "No Favorite Quotes Yet"}
        actions={
          <ActionPanel>
            {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={load} />}
            <Action
              title="Show Daily Quote"
              onAction={() => launchCommand({ name: "today-quote", type: LaunchType.UserInitiated })}
            />
          </ActionPanel>
        }
      />
      {favorites?.map((quote) => (
        <List.Item
          key={quote.id}
          id={quote.id}
          title={quote.text}
          subtitle={quote.author}
          keywords={[quote.author]}
          detail={<List.Item.Detail markdown={quoteMarkdown(quote)} />}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard title="Copy Quote" content={copyText(quote)} />
              <Action
                title="Remove from Favorites"
                icon={Icon.StarDisabled}
                shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                onAction={() => remove(quote)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
