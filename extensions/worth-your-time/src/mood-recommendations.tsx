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
  getMoodRecommendations,
  getMovieDetails,
  rateMovie,
} from "./api";
import type { MoodRecommendation } from "./types";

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

const PRESET_MOODS = [
  { title: "Cozy", value: "cozy", icon: Icon.MugSteam },
  { title: "Intense", value: "intense", icon: Icon.Bolt },
  { title: "Mind-bending", value: "mind-bending", icon: Icon.Layers },
  { title: "Uplifting", value: "uplifting", icon: Icon.Sun },
  { title: "Dark", value: "dark", icon: Icon.Moon },
  { title: "Romantic", value: "romantic", icon: Icon.Heart },
  { title: "Adventurous", value: "adventurous", icon: Icon.Compass },
  { title: "Nostalgic", value: "nostalgic", icon: Icon.Clock },
  { title: "Thoughtful", value: "thoughtful", icon: Icon.LightBulb },
  { title: "Scary", value: "scary", icon: Icon.ExclamationMark },
];

function RecommendationDetail({
  recommendation,
}: {
  recommendation: MoodRecommendation;
}) {
  const markdown = `
# ${recommendation.title} (${recommendation.year})

${recommendation.posterUrl ? `![Poster](${recommendation.posterUrl})` : ""}

## Estimated taste match · ${recommendation.matchScore}/100

${recommendation.reason}

${recommendation.similarTo.length > 0 ? `\n**Similar to your favorites:** ${recommendation.similarTo.join(", ")}` : ""}

${recommendation.availableOn.length > 0 ? `\n**Available on:** ${recommendation.availableOn.join(", ")}` : ""}
`;

  async function handleWatchTrailer() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Finding trailer...",
    });
    try {
      const details = await getMovieDetails({
        title: recommendation.title,
        year: recommendation.year,
        type: recommendation.type,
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
      title: "Adding to watchlist...",
    });
    try {
      await addToWatchlist({
        title: recommendation.title,
        year: recommendation.year,
        type: recommendation.type,
        reason: recommendation.reason,
        matchScore: recommendation.matchScore,
        posterUrl: recommendation.posterUrl ?? undefined,
      });
      toast.style = Toast.Style.Success;
      toast.title = "Added to watchlist";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to add";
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
        title: recommendation.title,
        year: recommendation.year,
        type: recommendation.type,
        rating,
        posterUrl: recommendation.posterUrl ?? undefined,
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
            title="Estimated taste match"
            text={`${recommendation.matchScore}/100`}
          />
          <Detail.Metadata.Label
            title="Type"
            text={recommendation.type === "series" ? "TV Series" : "Movie"}
          />
          <Detail.Metadata.Label
            title="Year"
            text={String(recommendation.year)}
          />
          {recommendation.similarTo.length > 0 && (
            <Detail.Metadata.TagList title="Similar To">
              {recommendation.similarTo.map((title) => (
                <Detail.Metadata.TagList.Item
                  key={title}
                  text={title}
                  color={Color.Blue}
                />
              ))}
            </Detail.Metadata.TagList>
          )}
          {recommendation.availableOn.length > 0 && (
            <Detail.Metadata.TagList title="Available On">
              {recommendation.availableOn.map((platform) => (
                <Detail.Metadata.TagList.Item
                  key={platform}
                  text={platform}
                  color={Color.Purple}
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
              title="Add to Watchlist"
              icon={Icon.Plus}
              onAction={handleAddToWatchlist}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "w" },
                Windows: { modifiers: ["ctrl", "shift"], key: "w" },
              }}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Rate Movie">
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
              title="Copy Recommendation"
              content={`${recommendation.title} (${recommendation.year}): ${recommendation.reason}`}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.OpenInBrowser
              title="Search on TMDB"
              url={`https://www.themoviedb.org/search?query=${encodeURIComponent(recommendation.title)}`}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function RecommendationsList({ mood }: { mood: string }) {
  const { isLoading, data, error, revalidate } = useCachedPromise(
    async (m: string) => {
      const response = await getMoodRecommendations(m);
      return response.recommendations;
    },
    [mood],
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
            {isAuthError && (
              <Action
                title="Open Extension Preferences"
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
    <List isLoading={isLoading} navigationTitle={`${mood} Recommendations`}>
      <List.Section
        title={`${mood.charAt(0).toUpperCase() + mood.slice(1)} Picks`}
        subtitle={data?.length ? `${data.length} recommendations` : undefined}
      >
        {data?.map((rec) => (
          <List.Item
            key={`${rec.title}-${rec.year}`}
            title={rec.title}
            subtitle={rec.type === "series" ? "TV Series" : "Movie"}
            accessories={[
              { text: String(rec.year) },
              {
                text: `${rec.matchScore}/100`,
                icon: Icon.Star,
                tooltip: `Estimated taste match ${rec.matchScore} out of 100`,
              },
            ]}
            icon={
              rec.posterUrl
                ? { source: rec.posterUrl }
                : { source: Icon.Video, tintColor: Color.SecondaryText }
            }
            actions={
              <ActionPanel>
                <Action.Push
                  title="View Details"
                  icon={Icon.Eye}
                  target={<RecommendationDetail recommendation={rec} />}
                />
                <Action.CopyToClipboard
                  title="Copy Title"
                  content={`${rec.title} (${rec.year})`}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action.OpenInBrowser
                  title="Search on TMDB"
                  url={`https://www.themoviedb.org/search?query=${encodeURIComponent(rec.title)}`}
                />
                <Action
                  title="Refresh Recommendations"
                  icon={Icon.ArrowClockwise}
                  onAction={revalidate}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {!isLoading && (!data || data.length === 0) && (
        <List.EmptyView
          title="No Recommendations"
          description="Could not find recommendations for this mood"
          icon={Icon.Video}
        />
      )}
    </List>
  );
}

export default function Command() {
  const [selectedMood, setSelectedMood] = useState<string | null>(null);
  const [customMood, setCustomMood] = useState("");

  if (selectedMood) {
    return <RecommendationsList mood={selectedMood} />;
  }

  return (
    <List
      searchText={customMood}
      onSearchTextChange={setCustomMood}
      searchBarPlaceholder="Type a custom mood or select below..."
    >
      {customMood.length >= 3 && (
        <List.Section title="Custom Mood">
          <List.Item
            title={`"${customMood}"`}
            subtitle="Get recommendations for this mood"
            icon={Icon.MagnifyingGlass}
            actions={
              <ActionPanel>
                <Action
                  title="Get Recommendations"
                  icon={Icon.FilmStrip}
                  onAction={() => setSelectedMood(customMood)}
                />
              </ActionPanel>
            }
          />
        </List.Section>
      )}

      <List.Section title="Preset Moods">
        {PRESET_MOODS.map((mood) => (
          <List.Item
            key={mood.value}
            title={mood.title}
            icon={mood.icon}
            actions={
              <ActionPanel>
                <Action
                  title="Get Recommendations"
                  icon={Icon.FilmStrip}
                  onAction={() => setSelectedMood(mood.value)}
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
