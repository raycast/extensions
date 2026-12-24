import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  List,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  addToWatchlist,
  checkMovie,
  getMovieDetails,
  rateMovie,
  searchMovies,
} from "./api";
import type { CheckResult, SearchResult } from "./types";

function getVerdictIcon(verdict: string) {
  switch (verdict) {
    case "watch":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "skip":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    case "maybe":
      return { source: Icon.QuestionMarkCircle, tintColor: Color.Yellow };
    default:
      return Icon.Circle;
  }
}

function getVerdictColor(verdict: string): Color {
  switch (verdict) {
    case "watch":
      return Color.Green;
    case "skip":
      return Color.Red;
    case "maybe":
      return Color.Yellow;
    default:
      return Color.PrimaryText;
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

function VerdictDetail({
  movie,
  result,
}: {
  movie: SearchResult;
  result: CheckResult;
}) {
  const verdictText = result.verdict.toUpperCase();
  const validYear = movie.year > 0 ? movie.year : undefined;
  const movieId = result.movieId ?? movie.id ?? undefined;

  const markdown = `
# ${movie.title}${validYear ? ` (${validYear})` : ""}

${result.posterUrl ? `![Poster](${result.posterUrl})` : ""}

## ${verdictText} — Estimated taste match · ${result.matchScore}/100

${result.explanation}

${result.similarTo.length > 0 ? `\n**Similar to:** ${result.similarTo.join(", ")}` : ""}
`;

  async function handleWatchTrailer() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Finding trailer...",
    });
    try {
      const details = await getMovieDetails({
        title: movie.title,
        year: validYear,
        type: movie.type,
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

  async function handleAddToWatchlist() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Saving to watchlist...",
    });
    try {
      await addToWatchlist({
        movieId,
        title: movie.title,
        year: validYear,
        type: movie.type,
        reason: result.explanation,
        matchScore: result.matchScore,
        posterUrl: result.posterUrl ?? undefined,
      });
      toast.style = Toast.Style.Success;
      toast.title = "In your watchlist";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't save";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  async function handleRate(rating: number) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Saving rating...",
    });
    try {
      await rateMovie({
        movieId,
        title: movie.title,
        year: validYear,
        type: movie.type,
        rating,
        posterUrl: result.posterUrl ?? undefined,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Rated ${rating} stars`;
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to save rating";
      toast.message = err instanceof Error ? err.message : "Unknown error";
    }
  }

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Verdict"
            text={{
              value: result.verdict.toUpperCase(),
              color: getVerdictColor(result.verdict),
            }}
            icon={getVerdictIcon(result.verdict)}
          />
          <Detail.Metadata.Label
            title="Estimated taste match"
            text={`${result.matchScore}/100`}
          />
          <Detail.Metadata.Label
            title="Type"
            text={result.type === "series" ? "TV show" : "Movie"}
          />
          <Detail.Metadata.Label title="Year" text={String(result.year)} />
          {result.similarTo.length > 0 && (
            <Detail.Metadata.TagList title="Similar To">
              {result.similarTo.map((title) => (
                <Detail.Metadata.TagList.Item
                  key={title}
                  text={title}
                  color={Color.Blue}
                />
              ))}
            </Detail.Metadata.TagList>
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section title="Actions">
            <Action
              title="Watch Trailer"
              icon={Icon.Play}
              onAction={handleWatchTrailer}
            />
            <Action
              title="Save to Watchlist"
              icon={Icon.Plus}
              onAction={handleAddToWatchlist}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "w" },
                Windows: { modifiers: ["ctrl", "shift"], key: "w" },
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="I've seen it">
            {RATING_OPTIONS.map((opt) => (
              <Action
                key={opt.value}
                title={opt.label}
                icon={Icon.Star}
                onAction={() => handleRate(opt.value)}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section title="Other">
            <Action.CopyToClipboard
              title="Copy Verdict"
              content={`${movie.title} (${movie.year}): ${result.verdict.toUpperCase()} — Estimated taste match · ${result.matchScore}/100. ${result.explanation}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.OpenInBrowser
              title="Search on TMDB"
              url={`https://www.themoviedb.org/search?query=${encodeURIComponent(movie.title)}`}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function MovieCheckView({ movie }: { movie: SearchResult }) {
  const { isLoading, data, error, revalidate } = useCachedPromise(
    async (m: SearchResult) => {
      return await checkMovie({
        title: m.title,
        year: m.year > 0 ? m.year : undefined,
        tmdbId: m.tmdbId,
        type: m.type,
        movieId: m.id ?? undefined,
      });
    },
    [movie],
    { keepPreviousData: false },
  );

  if (error) {
    const isAuthError =
      error.message.includes("API key") || error.message.includes("401");
    return (
      <Detail
        markdown={`# Error\n\n${error.message}${isAuthError ? "\n\nPlease check your API key in the extension preferences." : ""}`}
        actions={
          <ActionPanel>
            <Action
              title="Retry"
              icon={Icon.ArrowClockwise}
              onAction={revalidate}
            />
            {isAuthError && (
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            )}
          </ActionPanel>
        }
      />
    );
  }

  if (isLoading || !data) {
    const loadingMarkdown = `
# ${movie.title}${movie.year > 0 ? ` (${movie.year})` : ""}

${movie.posterUrl ? `![Loading...](${movie.posterUrl})` : ""}

*${movie.type === "series" ? "TV show" : "Movie"}*

---

Analyzing against your preferences...
`;
    return <Detail isLoading markdown={loadingMarkdown} />;
  }

  return <VerdictDetail movie={movie} result={data} />;
}

export default function Command() {
  const [searchText, setSearchText] = useState("");

  const { isLoading, data, error, revalidate } = useCachedPromise(
    async (query: string) => {
      if (query.length < 2) return { results: [] };
      return await searchMovies(query);
    },
    [searchText],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Search Failed" },
    },
  );

  const results = data?.results ?? [];

  const isAuthError =
    error?.message?.includes("API key") || error?.message?.includes("401");

  if (isAuthError) {
    return (
      <Detail
        markdown={
          "# API Key Required\n\nPlease configure your API key in the extension preferences.\n\nGet your API key from [worthyourtime.xyz/settings](https://worthyourtime.xyz/settings)"
        }
        actions={
          <ActionPanel>
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              onAction={openExtensionPreferences}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List
      isLoading={isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search for a movie or TV show..."
      throttle
    >
      {data?.correctedTo && (
        <List.Section title={`Showing results for "${data.correctedTo}"`}>
          <List.Item
            title={`Did you mean "${data.correctedTo}"?`}
            subtitle={`Corrected from "${data.correctedFrom}"`}
            icon={Icon.MagnifyingGlass}
          />
        </List.Section>
      )}

      <List.Section
        title="Results"
        subtitle={results.length ? `${results.length} found` : undefined}
      >
        {results.map((movie) => (
          <List.Item
            key={`${movie.title}-${movie.year}-${movie.type}`}
            title={movie.title}
            subtitle={movie.type === "series" ? "TV show" : "Movie"}
            accessories={[{ text: String(movie.year) }]}
            icon={
              movie.posterUrl
                ? { source: movie.posterUrl }
                : { source: Icon.Video, tintColor: Color.SecondaryText }
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="Check Movie"
                  icon={Icon.Eye}
                  target={<MovieCheckView movie={movie} />}
                />
                <Action.OpenInBrowser
                  title="Search on TMDB"
                  url={`https://www.themoviedb.org/search?query=${encodeURIComponent(movie.title)}`}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {searchText.length < 2 && (
        <List.EmptyView
          title="Search for a movie or TV show"
          description="Type at least 2 characters to search"
          icon={Icon.MagnifyingGlass}
        />
      )}

      {searchText.length >= 2 &&
        !isLoading &&
        error &&
        results.length === 0 && (
          <List.EmptyView
            title="Search Failed"
            description={error.message}
            icon={Icon.ExclamationMark}
            actions={
              <ActionPanel>
                <Action
                  title="Retry"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        )}

      {searchText.length >= 2 &&
        !isLoading &&
        !error &&
        results.length === 0 && (
          <List.EmptyView
            title="No Results"
            description={`No movies or TV shows found for "${searchText}"`}
            icon={Icon.Video}
          />
        )}
    </List>
  );
}
