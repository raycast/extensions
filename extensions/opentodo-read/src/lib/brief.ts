import type { Article } from "./read";

/** What an AI needs to know about an article, without its text. */
export const brief = (article: Article) => ({
  id: article.id,
  title: article.title,
  source: article.source,
  url: article.url,
  published: article.published,
  summary: article.summary,
  read: article.read,
  labels: article.labels,
  minutes: article.minutes,
  why: article.why,
});
