import { Action, ActionPanel, Detail, Icon, Toast, launchCommand, LaunchType, showToast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { copyText, quoteMarkdown, type Quote } from "./quotes";
import { isFavorite, pickAnotherQuote, readQuote, removeFavorite, saveFavorite } from "./storage";

type Selection = { quote: Quote; favorite: boolean };

export default function ShowDailyQuote() {
  const [selection, setSelection] = useState<Selection>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const working = useRef(false);

  async function load() {
    setLoading(true);
    setError(false);
    try {
      const quote = await readQuote();
      setSelection({ quote, favorite: await isFavorite(quote) });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function newQuote() {
    if (working.current) return;
    working.current = true;
    try {
      const quote = await pickAnotherQuote();
      setSelection({ quote, favorite: await isFavorite(quote) });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not get another quote" });
    } finally {
      working.current = false;
    }
  }

  async function toggleFavorite(current: Selection) {
    if (working.current) return;
    working.current = true;
    const { quote, favorite } = current;
    try {
      if (favorite) await removeFavorite(quote);
      else await saveFavorite(quote);
      setSelection({ quote, favorite: !favorite });
      await showToast({ style: Toast.Style.Success, title: favorite ? "Removed from Favorites" : "Added to Favorites" });
    } catch {
      await showToast({ style: Toast.Style.Failure, title: "Could not update Favorites" });
    } finally {
      working.current = false;
    }
  }

  return (
    <Detail
      isLoading={loading}
      markdown={selection ? quoteMarkdown(selection.quote) : error ? "Could not load the daily quote." : undefined}
      actions={
        <ActionPanel>
          {selection && (
            <>
              <Action.CopyToClipboard title="Copy Quote" content={copyText(selection.quote)} />
              <Action
                title="New Quote"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={newQuote}
              />
              <Action
                title={selection.favorite ? "Remove from Favorites" : "Add to Favorites"}
                icon={selection.favorite ? Icon.StarDisabled : Icon.Star}
                shortcut={{ modifiers: ["cmd"], key: "s" }}
                onAction={() => toggleFavorite(selection)}
              />
            </>
          )}
          {error && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={load} />}
          <Action
            title="Browse Favorite Quotes"
            icon={Icon.Star}
            onAction={() => launchCommand({ name: "favorite-quotes", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}
