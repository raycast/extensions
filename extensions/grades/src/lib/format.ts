import type { Business, PeriodSummary, Review } from "./api";

export function stars(rating: number | null | undefined): string {
  if (typeof rating !== "number" || rating < 1) {
    return "";
  }
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return "★".repeat(full) + "☆".repeat(5 - full);
}

export function ratingLabel(review: Review): string {
  if (typeof review.rating === "number" && review.rating > 0) {
    return stars(review.rating);
  }
  if (review.recommendation === "recommended" || review.recommendation === "positive") {
    return "Recommends";
  }
  if (review.recommendation === "not_recommended" || review.recommendation === "negative") {
    return "Does not recommend";
  }
  return "No rating";
}

export function siteName(review: Review): string {
  return review.site_name || review.source_name || "Review site";
}

export function authorName(review: Review): string {
  return (review.author ?? "").trim() || "Anonymous";
}

export function hasReply(review: Review): boolean {
  return Boolean(review.reply?.status || (review.response_text ?? "").trim());
}

export function replyText(review: Review): string {
  return (review.reply?.text ?? review.response_text ?? "").trim();
}

export function excerpt(text: string | null | undefined, max = 80): string {
  const plain = (text ?? "").replace(/\s+/g, " ").trim();
  return plain.length > max ? `${plain.slice(0, max - 1).trimEnd()}…` : plain;
}

/**
 * Review text is written by strangers: escape it so it renders as plain text (no links, no remote images).
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, (char) => `\\${char}`);
}

export function parseDate(value: string | null | undefined): Date | undefined {
  if (!value) {
    return undefined;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function formatDate(value: string | null | undefined): string {
  const date = parseDate(value);
  return date ? date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "";
}

export function businessLabel(business: Business): string {
  const nickname = (business.location_nickname ?? "").trim();
  return nickname && nickname !== business.name ? `${business.name} (${nickname})` : business.name;
}

export function businessCity(business: Business): string {
  return [business.address?.city, business.address?.state].filter(Boolean).join(", ");
}

/** Only https links are opened. */
export function safeUrl(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** A dashboard link only when it points to Grades.com. */
export function dashboardUrl(review: Review): string | undefined {
  const url = safeUrl(review.dashboard_url);
  if (!url) {
    return undefined;
  }
  const host = new URL(url).hostname;
  return host === "grades.com" || host.endsWith(".grades.com") ? url : undefined;
}

export type PeriodId = "7d" | "30d" | "90d" | "this-month" | "last-month" | "this-year" | "12m";

export const PERIODS: { id: PeriodId; title: string }[] = [
  { id: "7d", title: "Last 7 Days" },
  { id: "30d", title: "Last 30 Days" },
  { id: "90d", title: "Last 90 Days" },
  { id: "this-month", title: "This Month" },
  { id: "last-month", title: "Last Month" },
  { id: "this-year", title: "This Year" },
  { id: "12m", title: "Last 12 Months" },
];

function ymd(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** First and last day (both included) of a period, in local time. Never longer than the API's 366 days. */
export function periodRange(id: PeriodId, today: Date = new Date()): { from: string; to: string } {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysBack = (days: number) => new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  switch (id) {
    case "7d":
      return { from: ymd(daysBack(7)), to: ymd(end) };
    case "30d":
      return { from: ymd(daysBack(30)), to: ymd(end) };
    case "90d":
      return { from: ymd(daysBack(90)), to: ymd(end) };
    case "this-month":
      return { from: ymd(new Date(end.getFullYear(), end.getMonth(), 1)), to: ymd(end) };
    case "last-month":
      return {
        from: ymd(new Date(end.getFullYear(), end.getMonth() - 1, 1)),
        to: ymd(new Date(end.getFullYear(), end.getMonth(), 0)),
      };
    case "this-year":
      return { from: ymd(new Date(end.getFullYear(), 0, 1)), to: ymd(end) };
    case "12m":
      return { from: ymd(new Date(end.getFullYear() - 1, end.getMonth(), end.getDate() + 1)), to: ymd(end) };
  }
}

export function summaryText(businessName: string, summary: PeriodSummary): string {
  const lines = [
    `${businessName}: reviews from ${summary.from} to ${summary.to}`,
    `Total: ${summary.total}`,
    `Average rating: ${summary.average_rating !== null ? summary.average_rating.toFixed(2) : "none"}`,
  ];
  if (typeof summary.unanswered === "number") {
    lines.push(`Without a reply: ${summary.unanswered}`);
  }
  for (const star of ["5", "4", "3", "2", "1"]) {
    lines.push(`${star} ${star === "1" ? "star" : "stars"}: ${summary.by_rating[star] ?? 0}`);
  }
  for (const site of summary.by_platform) {
    lines.push(`${site.name ?? site.platform ?? "Other"}: ${site.count ?? 0}`);
  }
  return lines.join("\n");
}
