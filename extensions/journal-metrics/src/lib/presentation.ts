import type { JournalSource, OpenAlexError } from "./openalex.ts";
import {
  DASH,
  formatClockTime,
  formatCountry,
  formatCurrency,
  formatDecimal,
  formatDuration,
  formatInteger,
  formatPercent,
  formatSourceType,
  formatUsd,
  formatWebsiteForDisplay,
  formatYesNo,
  formatYesNoSince,
  joinTaxonomy,
  toHttpUrl,
} from "./format.ts";

export const CITEDNESS_LABEL = "2-year mean citedness";

export function buildCitednessNote(now: Date = new Date()): string {
  const year = now.getFullYear();
  return (
    "**2-year mean citedness** is the average number of citations received in the latest complete calendar year " +
    "by works published in the two preceding years, divided by the number of those works. " +
    `In ${year}, for example, it divides citations received in ${year - 1} by the number of works published in ${year - 3} and ${year - 2}.`
  );
}

export function escapeMarkdown(value: string): string {
  return value.replace(/\s+/g, " ").replace(/[\\`*_~[\]<>|]/g, "\\$&");
}

function buildTitleBlock(source: JournalSource): string[] {
  const lines: string[] = [`### ${escapeMarkdown(source.displayName)}`, ""];

  const subtitle: string[] = [];
  if (source.abbreviatedTitle && source.abbreviatedTitle !== source.displayName) {
    subtitle.push(escapeMarkdown(source.abbreviatedTitle));
  }
  if (source.issnL) subtitle.push(`ISSN-L ${source.issnL}`);
  if (subtitle.length > 0) lines.push(subtitle.join(" · "), "");

  return lines;
}

function buildMetricsTable(source: JournalSource): string[] {
  return [
    `| ${CITEDNESS_LABEL} | h-index | i10-index |`,
    "| :---: | :---: | :---: |",
    `| **${formatDecimal(source.citedness2y)}** | **${formatInteger(source.hIndex)}** | **${formatInteger(source.i10Index)}** |`,
  ];
}

/** Compact card shown next to the search results while browsing journals. */
export function buildJournalPreviewMarkdown(source: JournalSource): string {
  return [
    ...buildTitleBlock(source),
    ...buildMetricsTable(source),
    "",
    `**Works:** ${formatInteger(source.worksCount)} · **Citations:** ${formatInteger(source.citedByCount)} · **DOAJ:** ${formatYesNoSince(source.isInDoaj, source.doajSinceYear)}`,
  ].join("\n");
}

function lastPathSegment(value: string): string {
  return value.split("/").filter(Boolean).at(-1) ?? value;
}

function markdownLink(label: string, url: string): string {
  const safeUrl = url.replace(/\(/g, "%28").replace(/\)/g, "%29");
  return `[${escapeMarkdown(label)}](<${safeUrl}>)`;
}

function buildHomepageCell(source: JournalSource): string {
  const homepageUrl = toHttpUrl(source.homepageUrl);
  if (homepageUrl) {
    return markdownLink(formatWebsiteForDisplay(source.homepageUrl ?? homepageUrl), homepageUrl);
  }
  return source.homepageUrl ? escapeMarkdown(source.homepageUrl) : DASH;
}

function buildPublicationYears(source: JournalSource): string {
  const first = source.firstPublicationYear;
  const last = source.lastPublicationYear;
  if (first !== null && last !== null) return first === last ? String(first) : `${first}–${last}`;
  if (first !== null) return String(first);
  if (last !== null) return String(last);
  return DASH;
}

function buildIds(source: JournalSource): string {
  const ids = [`OpenAlex ${source.shortId}`];
  if (source.ids.mag) ids.push(`MAG ${source.ids.mag}`);
  if (source.ids.wikidata) ids.push(`Wikidata ${lastPathSegment(source.ids.wikidata)}`);
  if (source.ids.nlm.length > 0) ids.push(`NLM ${source.ids.nlm.join(", ")}`);
  return escapeMarkdown(ids.join(" · "));
}

function buildMetricsSummarySection(source: JournalSource): string[] {
  return [
    "| Works | OA Works | Citations |",
    "| ---: | ---: | ---: |",
    `| ${formatInteger(source.worksCount)} | ${formatInteger(source.oaWorksCount)} | ${formatInteger(source.citedByCount)} |`,
  ];
}

function buildOverviewSection(source: JournalSource): string[] {
  const publisher = escapeMarkdown(source.publisher ?? DASH);
  const country = escapeMarkdown(formatCountry(source.countryCode));
  const type = escapeMarkdown(formatSourceType(source.type));
  const issns = escapeMarkdown(source.issns.length > 0 ? source.issns.join(", ") : DASH);
  const alternateTitles = escapeMarkdown(source.alternateTitles.length > 0 ? source.alternateTitles.join(", ") : DASH);

  return [
    "#### Overview",
    "",
    "| Publisher | Country | Type | Publication Years |",
    "| :--- | :--- | :--- | :---: |",
    `| ${publisher} | ${country} | ${type} | ${buildPublicationYears(source)} |`,
    "",
    "| ISSNs | Homepage | Alternate Titles |",
    "| :--- | :--- | :--- |",
    `| ${issns} | ${buildHomepageCell(source)} | ${alternateTitles} |`,
    "",
    `**IDs:** ${buildIds(source)}`,
  ];
}

function buildIndexingSection(source: JournalSource): string[] {
  const listedIn = source.listedIn.length > 0 ? source.listedIn.map((list) => escapeMarkdown(list)).join(" · ") : DASH;
  return [
    "#### Indexing",
    "",
    "| Open Access | DOAJ | SciELO | OJS | CWTS Core | High OA Rate | Suspected Hijacked |",
    "| :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
    `| ${formatYesNo(source.isOa)} | ${formatYesNoSince(source.isInDoaj, source.doajSinceYear)} | ${formatYesNo(source.isInScielo)} | ${formatYesNo(source.isOjs)} | ${formatYesNo(source.isCore)} | ${formatYesNoSince(source.isHighOaRate, source.highOaRateSinceYear)} | ${formatYesNo(source.isSuspectedHijacked)} |`,
    "",
    `**Listed In:** ${listedIn}`,
  ];
}

function buildEditorialSection(source: JournalSource): string[] {
  const apc = source.apcUsd !== null ? formatUsd(source.apcUsd) : "Not listed";
  const prices =
    source.apcPrices.length > 0
      ? source.apcPrices.map((price) => formatCurrency(price.price, price.currency)).join(" · ")
      : DASH;
  const flipYear = source.oaFlipYear !== null ? String(source.oaFlipYear) : DASH;
  const societies =
    source.societies.length > 0
      ? source.societies
          .map((society) => {
            const label = society.organization ?? (society.url ? formatWebsiteForDisplay(society.url) : DASH);
            const url = toHttpUrl(society.url);
            return url ? markdownLink(label, url) : escapeMarkdown(label);
          })
          .join(" · ")
      : "None listed";

  return [
    "#### Editorial",
    "",
    "| APC (USD) | APC Prices | OA Flip Year | Societies |",
    "| :---: | :---: | :---: | :--- |",
    `| ${apc} | ${prices} | ${flipYear} | ${societies} |`,
  ];
}

function buildTopicsSection(source: JournalSource): string[] {
  const topics = source.topics.slice(0, 10);
  if (topics.length === 0) return [];

  const lines = ["#### Topics", "", "| Topic | Share | Field |", "| :--- | :---: | :--- |"];
  for (const topic of topics) {
    const shareParts: string[] = [];
    if (topic.share !== null) shareParts.push(`${formatPercent(topic.share)} share`);
    if (topic.count !== null) shareParts.push(`${formatInteger(topic.count)} works`);
    const share = shareParts.length > 0 ? shareParts.join(" · ") : DASH;
    const taxonomy = joinTaxonomy(topic.domain, topic.field, topic.subfield);
    lines.push(`| ${escapeMarkdown(topic.displayName)} | ${share} | ${taxonomy ? escapeMarkdown(taxonomy) : DASH} |`);
  }
  if (source.topics.length > topics.length) {
    lines.push("", `_Showing the top ${topics.length} of ${source.topics.length} topics from OpenAlex._`);
  }
  return lines;
}

function buildHistorySection(source: JournalSource): string[] {
  const sortedYears = [...source.countsByYear].sort((left, right) => right.year - left.year);
  const recentYears = sortedYears.slice(0, 10);
  const lines = ["#### Publication History", ""];

  if (recentYears.length === 0) {
    lines.push("_OpenAlex reports no yearly counts for this source._");
    return lines;
  }

  lines.push("Works are counted by publication year; citations are counted by the year they were received.", "");
  lines.push("| Year | Works | OA Works | Citations |");
  lines.push("| ---: | ---: | ---: | ---: |");
  for (const entry of recentYears) {
    lines.push(
      `| ${entry.year} | ${formatInteger(entry.worksCount)} | ${formatInteger(entry.oaWorksCount)} | ${formatInteger(entry.citedByCount)} |`,
    );
  }
  if (sortedYears.length > recentYears.length) {
    lines.push(
      "",
      `_Showing the ${recentYears.length} most recent years of ${sortedYears.length} reported by OpenAlex._`,
    );
  }
  return lines;
}

/** Single-column details page: every section is a compact table in one scrollable flow. */
export function buildJournalMarkdown(source: JournalSource, now: Date = new Date()): string {
  const sections: string[] = [];

  sections.push([...buildTitleBlock(source), ...buildMetricsTable(source)].join("\n"));
  sections.push(buildCitednessNote(now));
  sections.push(buildMetricsSummarySection(source).join("\n"));
  sections.push(buildOverviewSection(source).join("\n"));
  sections.push(buildIndexingSection(source).join("\n"));
  sections.push(buildEditorialSection(source).join("\n"));

  const topicsSection = buildTopicsSection(source);
  if (topicsSection.length > 0) sections.push(topicsSection.join("\n"));

  sections.push(buildHistorySection(source).join("\n"));
  return sections.join("\n\n");
}

export type EmptyStateIcon = "key" | "clock" | "search" | "warning" | "info";

export interface ErrorPresentation {
  icon: EmptyStateIcon;
  title: string;
  description: string;
  showRetry: boolean;
  showPreferences: boolean;
  showSearchJournals?: boolean;
}

export function describeOpenAlexError(
  error: OpenAlexError,
  context: { issn?: string | null; now?: number } = {},
): ErrorPresentation {
  const now = context.now ?? Date.now();
  switch (error.kind) {
    case "unauthorized":
      return {
        icon: "key",
        title: "Invalid API Key",
        description:
          "OpenAlex rejected the API key. Check that it is copied correctly and still active at openalex.org → Settings → API key.",
        showRetry: true,
        showPreferences: true,
      };
    case "rate_limited": {
      const reset =
        typeof error.resetSeconds === "number"
          ? ` It resets in ${formatDuration(error.resetSeconds)} (around ${formatClockTime(now + error.resetSeconds * 1000)}).`
          : " Wait for it to reset and try again.";
      return {
        icon: "clock",
        title: "Rate Limit Reached",
        description: `OpenAlex's rate limit for this key was reached.${reset}`,
        showRetry: true,
        showPreferences: true,
      };
    }
    case "not_found": {
      const issn = context.issn ? ` for ISSN ${context.issn}` : "";
      return {
        icon: "search",
        title: "ISSN Not Found",
        description: `OpenAlex has no record${issn}. Check the number, or search by journal title instead.`,
        showRetry: true,
        showPreferences: false,
        showSearchJournals: true,
      };
    }
    case "network":
      return {
        icon: "warning",
        title: "Connection Failed",
        description: error.message,
        showRetry: true,
        showPreferences: false,
      };
    case "http":
      return {
        icon: "warning",
        title: "Request Failed",
        description: error.message,
        showRetry: true,
        showPreferences: false,
      };
  }
}

export type ApiKeyProblem = "missing" | "malformed";

export function describeApiKeyProblem(problem: ApiKeyProblem): ErrorPresentation {
  if (problem === "missing") {
    return {
      icon: "key",
      title: "OpenAlex API Key Required",
      description:
        "Add your OpenAlex API key in the extension preferences to look up journals. Get a free key at openalex.org → Settings → API key.",
      showRetry: false,
      showPreferences: true,
    };
  }
  return {
    icon: "key",
    title: "Invalid API Key",
    description:
      "The OpenAlex API key in the extension preferences contains spaces or line breaks. Copy the key again and paste it into the extension preferences.",
    showRetry: false,
    showPreferences: true,
  };
}

export function describeInvalidIssn(raw: string): { title: string; description: string } {
  return {
    title: "Invalid ISSN",
    description: `“${raw}” has an invalid check digit. An ISSN has eight characters, and the last one can be X. Check the number and try again.`,
  };
}

export function buildSearchRowSubtitle(source: JournalSource): string {
  const parts: string[] = [];
  if (source.abbreviatedTitle) parts.push(source.abbreviatedTitle);
  const issn = source.issnL ?? source.issns[0];
  if (issn) parts.push(`ISSN ${issn}`);
  return parts.join(" · ");
}
