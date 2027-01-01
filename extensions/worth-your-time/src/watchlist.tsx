import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  getMovieDetails,
  getWatchlist,
  markAsWatched,
  removeFromWatchlist,
} from "./api";
import type { WatchlistItem } from "./types";

type SortOption =
  | "date-desc"
  | "date-asc"
  | "score-desc"
  | "score-asc"
  | "title-asc"
  | "title-desc"
  | "year-desc"
  | "year-asc";

const SORT_OPTIONS: { value: SortOption; title: string }[] = [
  { value: "date-desc", title: "Date Added (Newest)" },
  { value: "date-asc", title: "Date Added (Oldest)" },
  { value: "score-desc", title: "Estimated Taste Match (Highest)" },
  { value: "score-asc", title: "Estimated Taste Match (Lowest)" },
  { value: "title-asc", title: "Title (A-Z)" },
  { value: "title-desc", title: "Title (Z-A)" },
  { value: "year-desc", title: "Year (Newest)" },
  { value: "year-asc", title: "Year (Oldest)" },
];

function sortWatchlist(
  items: WatchlistItem[],
  sortBy: SortOption,
): WatchlistItem[] {
  const sorted = [...items];
  switch (sortBy) {
    case "date-desc":
      return sorted.sort((a, b) => b.addedAt - a.addedAt);
    case "date-asc":
      return sorted.sort((a, b) => a.addedAt - b.addedAt);
    case "score-desc":
      return sorted.sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
    case "score-asc":
      return sorted.sort((a, b) => (a.matchScore ?? 0) - (b.matchScore ?? 0));
    case "title-asc":
      return sorted.sort((a, b) => a.title.localeCompare(b.title));
    case "title-desc":
      return sorted.sort((a, b) => b.title.localeCompare(a.title));
    case "year-desc":
      return sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    case "year-asc":
      return sorted.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    default:
      return sorted;
  }
}

const RATING_OPTIONS = [
  { value: 5, label: "★★★★★ Loved it" },
  { value: 4.5, label: "★★★★½ Really great" },
  { value: 4, label: "★★★★ Liked it" },
  { value: 3.5, label: "★★★½ Pretty good" },
  { value: 3, label: "★★★ It was okay" },
  { value: 2.5, label: "★★½ Meh" },
  { value: 2, label: "★★ Didn't enjoy" },
  { value: 1.5, label: "★½ Bad" },
  { value: 1, label: "★ Really bad" },
  { value: 0.5, label: "½ Terrible" },
];

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function WatchlistItemDetail({
  item,
  onUpdate,
}: {
  item: WatchlistItem;
  onUpdate: () => void;
}) {
  const { pop } = useNavigation();
  const markdown = `
# ${item.title}${item.year ? ` (${item.year})` : ""}

${item.posterUrl ? `![Poster](${item.posterUrl})` : ""}

${item.matchScore !== undefined ? `## Estimated taste match · ${item.matchScore}/100\n` : ""}

${item.reason || ""}

**Added:** ${formatDate(item.addedAt)}
`;

  async function handleWatchTrailer() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Finding trailer...",
    });
    try {
      const details = await getMovieDetails({
        title: item.title,
        year: item.year,
        type: item.type as "movie" | "series",
      });
      if (details.trailerUrl) {
        await open(details.trailerUrl);
        toast.style = Toast.Style.Success;
        toast.title = "Opening trailer";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "No trailer found";
      }
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to find trailer";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  async function handleMarkWatched(rating: number) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Marking as watched...",
    });
    try {
      await markAsWatched({
        movieId: item.movieId || undefined,
        title: item.title,
        year: item.year,
        type: item.type,
        rating,
        posterUrl: item.posterUrl,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Marked as watched (${rating}/5)`;
      onUpdate();
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to mark as watched";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  async function handleRemove() {
    const confirmed = await confirmAlert({
      title: "Remove from Watchlist?",
      message: `Are you sure you want to remove "${item.title}" from your watchlist?`,
      primaryAction: {
        title: "Remove",
        style: Alert.ActionStyle.Destructive,
      },
    });

    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Removing...",
    });
    try {
      await removeFromWatchlist({
        title: item.title,
        movieId: item.movieId || undefined,
        year: item.year,
        type: item.type,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Removed from watchlist";
      onUpdate();
      pop();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to remove";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Type"
            text={item.type === "series" ? "TV show" : "Movie"}
          />
          {item.year && (
            <Detail.Metadata.Label title="Year" text={String(item.year)} />
          )}
          {item.matchScore !== undefined && (
            <Detail.Metadata.Label
              title="Estimated taste match"
              text={`${item.matchScore}/100`}
            />
          )}
          <Detail.Metadata.Label
            title="Added"
            text={formatDate(item.addedAt)}
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="I've seen it">
            {RATING_OPTIONS.map((opt) => (
              <Action
                key={opt.value}
                title={opt.label}
                icon={Icon.Star}
                onAction={() => handleMarkWatched(opt.value)}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section title="Actions">
            <Action
              title="Watch Trailer"
              icon={Icon.Play}
              onAction={handleWatchTrailer}
            />
            <Action
              title="Remove from Watchlist"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              onAction={handleRemove}
              shortcut={Keyboard.Shortcut.Common.Remove}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Other">
            <Action.OpenInBrowser
              title="Search on TMDB"
              url={`https://www.themoviedb.org/search?query=${encodeURIComponent(item.title)}`}
            />
            <Action.CopyToClipboard
              title="Copy Title"
              content={`${item.title}${item.year ? ` (${item.year})` : ""}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [sortBy, setSortBy] = useState<SortOption>("date-desc");

  const { isLoading, data, error, revalidate } = useCachedPromise(
    async () => {
      const response = await getWatchlist();
      return response.items;
    },
    [],
    { keepPreviousData: false },
  );

  const sortedData = data ? sortWatchlist(data, sortBy) : [];

  if (error) {
    const isAuthError =
      error.message.includes("API key") || error.message.includes("401");
    return (
      <Detail
        markdown={`# Error\n\n${error.message}${isAuthError ? "\n\nPlease check your API key in the extension preferences." : ""}`}
        actions={
          <ActionPanel>
            {isAuthError && (
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            )}
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search your watchlist..."
      searchBarAccessory={
        <List.Dropdown
          tooltip="Sort By"
          storeValue
          onChange={(value) => setSortBy(value as SortOption)}
        >
          {SORT_OPTIONS.map((option) => (
            <List.Dropdown.Item
              key={option.value}
              title={option.title}
              value={option.value}
            />
          ))}
        </List.Dropdown>
      }
    >
      <List.Section
        title="Watchlist"
        subtitle={
          sortedData.length
            ? `${sortedData.length} ${sortedData.length === 1 ? "title" : "titles"}`
            : undefined
        }
      >
        {sortedData.map((item) => (
          <List.Item
            key={item._id}
            title={item.title}
            subtitle={item.type === "series" ? "TV show" : "Movie"}
            accessories={[
              ...(item.matchScore !== undefined
                ? [
                    {
                      text: `${item.matchScore}/100`,
                      icon: Icon.Star,
                      tooltip: `Estimated taste match ${item.matchScore} out of 100`,
                    },
                  ]
                : []),
              { text: item.year ? String(item.year) : "" },
              { text: formatDate(item.addedAt), icon: Icon.Calendar },
            ]}
            icon={
              item.posterUrl
                ? { source: item.posterUrl }
                : { source: Icon.Video, tintColor: Color.SecondaryText }
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Details"
                  icon={Icon.Eye}
                  target={
                    <WatchlistItemDetail item={item} onUpdate={revalidate} />
                  }
                />
                <ActionPanel.Submenu title="I've Seen It…" icon={Icon.Star}>
                  {RATING_OPTIONS.map((opt) => (
                    <Action
                      key={opt.value}
                      title={opt.label}
                      icon={Icon.Star}
                      onAction={async () => {
                        const toast = await showToast({
                          style: Toast.Style.Animated,
                          title: "Marking as watched...",
                        });
                        try {
                          await markAsWatched({
                            movieId: item.movieId || undefined,
                            title: item.title,
                            year: item.year,
                            type: item.type,
                            rating: opt.value,
                            posterUrl: item.posterUrl,
                          });
                          toast.style = Toast.Style.Success;
                          toast.title = `Marked as watched (${opt.value}/5)`;
                          revalidate();
                        } catch (err) {
                          toast.style = Toast.Style.Failure;
                          toast.title = "Failed";
                          toast.message =
                            err instanceof Error
                              ? err.message
                              : "Unknown error";
                        }
                      }}
                    />
                  ))}
                </ActionPanel.Submenu>
                <ActionPanel.Section>
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    onAction={revalidate}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {!isLoading && (!data || data.length === 0) && (
        <List.EmptyView
          title="Watchlist Empty"
          description="Check a movie or TV show to save it to your watchlist"
          icon={Icon.Video}
        />
      )}
    </List>
  );
}
