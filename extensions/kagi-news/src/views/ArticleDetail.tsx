// Display detailed article with configurable sections and source links

import { Detail, getPreferenceValues, Action, ActionPanel, Icon } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { Article, Source } from "../interfaces";
import { API_BASE_URL, linkifyMarkdown, buildReferenceMap } from "../utils";

// A section is rendered as bullets for a list, as a paragraph for a text, and is skipped when empty or disabled
interface Section {
  show: boolean;
  title?: string;
  content: string | string[] | undefined;
}

function buildMarkdown(article: Article, preferences: Preferences): string {
  const refMap = buildReferenceMap(article.sources ?? []);
  const text = (value: string | undefined) => (value ? linkifyMarkdown(value, refMap) : undefined);
  const list = (values: string[] | undefined) => values?.map((value) => linkifyMarkdown(value, refMap));
  const image = (img: Article["primary_image"], alt: string) =>
    img?.url ? `![${alt}](${img.url})${img.caption ? `\n\n*${img.caption}*` : ""}` : undefined;
  const link = (story: { title: string; url: string }) => `[${story.title}](${API_BASE_URL}${story.url})`;

  const quote = article.quote
    ? `> "${article.quote}"${
        article.quoteAuthor
          ? `\n\n— ${article.quoteAuthor}${article.quoteAttribution ? ` (${article.quoteAttribution})` : ""}`
          : ""
      }`
    : undefined;

  // Official Kagi News order (https://news.kagi.com/), then the additional sections it doesn't display
  const sections: Section[] = [
    { show: preferences.showPrimaryImage, content: image(article.primary_image, "Primary Image") },
    { show: true, title: "Summary", content: text(article.summary) },
    { show: preferences.showTalkingPoints, title: "Highlights", content: list(article.highlights) },
    { show: preferences.showQuote, title: "Quote", content: quote },
    { show: preferences.showSecondaryImage, content: image(article.secondary_image, "Secondary Image") },
    {
      show: preferences.showPerspectives,
      title: "Perspectives",
      content: list(article.perspectives?.map((perspective) => perspective.text)),
    },
    {
      show: preferences.showHistoricalBackground,
      title: "Historical Background",
      content: text(article.historicalBackground),
    },
    {
      show: preferences.showHumanitarianImpact,
      title: "Humanitarian Impact",
      content: text(article.humanitarianImpact),
    },
    { show: preferences.showTechnicalDetails, title: "Technical Details", content: list(article.technicalDetails) },
    { show: preferences.showBusinessAngleText, title: "Business Angle", content: text(article.businessAngleText) },
    {
      show: preferences.showBusinessAnglePoints,
      title: "Business Angle Points",
      content: list(article.businessAnglePoints),
    },
    {
      show: preferences.showScientificSignificance,
      title: "Scientific Significance",
      content: list(article.scientificSignificance),
    },
    { show: preferences.showTravelAdvisory, title: "Travel Advisory", content: list(article.travelAdvisory) },
    {
      show: preferences.showPerformanceStatistics,
      title: "Performance Statistics",
      content: list(article.performanceStatistics),
    },
    { show: preferences.showLeagueStandings, title: "League Standings", content: text(article.leagueStandings) },
    { show: preferences.showDesignPrinciples, title: "Design Principles", content: text(article.designPrinciples) },
    {
      show: preferences.showUserExperienceImpact,
      title: "User Experience Impact",
      content: text(article.userExperienceImpact),
    },
    { show: preferences.showGameplayMechanics, title: "Gameplay Mechanics", content: list(article.gameplayMechanics) },
    { show: preferences.showIndustryImpact, title: "Industry Impact", content: list(article.industryImpact) },
    {
      show: preferences.showTechnicalSpecifications,
      title: "Technical Specifications",
      content: text(article.technicalSpecifications),
    },
    {
      show: preferences.showTimeline,
      title: "Timeline of Events",
      content: list(article.timeline?.map((event) => `**${event.date}**: ${event.content}`)),
    },
    {
      show: preferences.showInternationalReactions,
      title: "International Reactions",
      content: list(article.internationalReactions),
    },
    {
      show: preferences.showSuggestedQna,
      title: "Quick Questions",
      content: text(article.suggestedQna?.map((item) => `**${item.question}**\n\n${item.answer}`).join("\n\n")),
    },
    { show: preferences.showUserActionItems, title: "Action Items", content: list(article.userActionItems) },
    { show: preferences.showDidYouKnow, title: "Did You Know?", content: text(article.didYouKnow) },
    {
      show: preferences.showOtherAngles,
      title: "Other Angles",
      content: article.otherAngles?.map(
        (angle) => `${link(angle)}${angle.category_name ? ` (${angle.category_name})` : ""}`,
      ),
    },
    {
      show: preferences.showPreviousStory,
      title: "Previous Story",
      content: article.previousStory ? [link(article.previousStory)] : undefined,
    },
    {
      show: preferences.showCulinarySignificance,
      title: "Culinary Significance",
      content: text(article.culinarySignificance),
    },
    {
      show: preferences.showDestinationHighlights,
      title: "Destination Highlights",
      content: text(article.destinationHighlights),
    },
    { show: preferences.showDiyTips, title: "DIY Tips", content: text(article.diyTips) },
    {
      show: preferences.showEconomicImplications,
      title: "Economic Implications",
      content: text(article.economicImplications),
    },
    { show: preferences.showFutureOutlook, title: "Future Outlook", content: text(article.futureOutlook) },
    {
      show: preferences.showGeopoliticalContext,
      title: "Geopolitical Context",
      content: text(article.geopoliticalContext),
    },
    { show: preferences.showKeyPlayers, title: "Key Players", content: list(article.keyPlayers) },
    { show: preferences.showLocation, title: "Location", content: text(article.location) },
  ];

  const body = sections
    .filter(({ show, content }) => show && (Array.isArray(content) ? content.length > 0 : content))
    .map(({ title, content }) => {
      const markdown = Array.isArray(content) ? content.map((item) => `- ${item}`).join("\n") : content;
      return title ? `## ${title}\n${markdown}` : markdown;
    });

  return [`# ${article.title}`, ...body].join("\n\n");
}

// Source host without its "www." prefix, as used for the numbered references
function getHost(source: Source): string {
  try {
    return new URL(source.url).hostname.replace(/^www\./, "");
  } catch {
    return "Invalid URL";
  }
}

interface ArticleDetailProps {
  article: Article;
}

export function ArticleDetail({ article }: ArticleDetailProps) {
  const preferences = getPreferenceValues<Preferences>();
  const [showSources, setShowSources] = useCachedState("show-sources", true);
  const sources = article.sources ?? [];

  return (
    <Detail
      markdown={buildMarkdown(article, preferences)}
      metadata={
        showSources && sources.length > 0 ? (
          <Detail.Metadata>
            <Detail.Metadata.Label
              title="Sources"
              text={`${article.uniqueDomains || 0} publishers • ${article.numberOfTitles || 0} articles`}
            />
            <Detail.Metadata.Separator />
            {sources.map((source, index) => (
              <Detail.Metadata.Link
                key={source.url}
                title={`${index + 1}. ${getHost(source)}`}
                target={source.url}
                text={source.name.trim()}
              />
            ))}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action
            title={showSources ? "Hide Sources" : "Show Sources"}
            icon={showSources ? Icon.EyeDisabled : Icon.Eye}
            // Same keys as Common.Duplicate, but this action is not a duplication: keep the existing shortcut
            // eslint-disable-next-line @raycast/prefer-common-shortcut
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "s" },
              Windows: { modifiers: ["ctrl", "shift"], key: "s" },
            }}
            onAction={() => setShowSources(!showSources)}
          />
        </ActionPanel>
      }
    />
  );
}
