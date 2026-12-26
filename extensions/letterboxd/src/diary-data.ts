import { load } from "cheerio";
import { getFullURL } from "./movie-data";

export function username(input = "") {
  return input
    .trim()
    .match(
      /^(?:(?:https?:\/\/)?(?:www\.)?letterboxd\.com\/|@)?([a-z0-9_]+)\/?$/i,
    )?.[1];
}

export const diaryURL = (user: string) => getFullURL(`/${user}/films/diary/`);

function stars(value: string) {
  const rating = Number(value);
  return rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2)
    ? "★".repeat(rating) + (rating % 1 ? "½" : "")
    : "";
}

export function parseDiary(xml: string) {
  const $ = load(xml, { xml: true });
  const channel = $("rss > channel");
  if (!channel.length) throw new Error("Missing Letterboxd RSS channel");

  return channel
    .children("item")
    .toArray()
    .flatMap((item) => {
      const entry = $(item);
      const field = (name: string) =>
        entry
          .children("letterboxd\\:" + name)
          .text()
          .trim();
      const title = field("filmTitle");
      const date = field("watchedDate");
      const link = entry.children("link").text().trim();
      if (
        !title ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !link.startsWith(getFullURL("/"))
      )
        return [];
      const slug = new URL(link).pathname.match(
        /^\/[\w]+\/film\/([\w-]+)\/(?:\d+\/)?$/,
      )?.[1];
      if (!slug) return [];

      const image = load(entry.children("description").text())("img")
        .first()
        .attr("src");
      return [
        {
          title,
          date,
          link,
          film: getFullURL(`/film/${slug}/`),
          poster: image?.startsWith("https://a.ltrbxd.com/")
            ? image
            : undefined,
          year: field("filmYear"),
          rating: stars(field("memberRating")),
          rewatch: field("rewatch") === "Yes",
        },
      ];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function loadDiary(user: string) {
  const response = await fetch(getFullURL(`/${user}/rss/`), {
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Diary unavailable (${response.status})`);
  return parseDiary(await response.text());
}

export function watchDate(iso: string) {
  return new Date(iso + "T12:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function recentWatches({
  user,
  data,
  error,
  setup,
}: {
  user?: string;
  data?: ReturnType<typeof parseDiary>;
  error?: unknown;
  setup: string;
}) {
  const entries = user ? (data?.slice(0, 10) ?? []) : [];
  const emptyState = !user
    ? { title: setup, subtitle: "Enter a public username or profile URL" }
    : error
      ? {
          title: "Diary unavailable",
          subtitle: "Check your username or refresh the diary",
        }
      : {
          title: "No recent watches",
          subtitle: `No dated entries in @${user}’s public feed`,
        };
  return { entries, emptyState, showingSaved: !!error && entries.length > 0 };
}
