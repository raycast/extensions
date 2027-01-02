import {
  JOBS_URL,
  jobsCacheKey,
  parseJobsFeed,
  resolveJobsUrl,
  type ParsedJobsFeed,
  type RaycastJob,
} from "./jobs-feed";
import type { FetchLike, RaycastTextCache } from "./runtime";

export function loadCachedJobs(
  cache: RaycastTextCache,
  jobsUrl = JOBS_URL,
): ParsedJobsFeed {
  const cacheKey = jobsCacheKey(jobsUrl);
  const cached = cache.get(cacheKey);
  if (!cached) return { entries: [], generatedAt: "", count: 0 };

  try {
    return parseJobsFeed(cached);
  } catch {
    cache.remove(cacheKey);
    return { entries: [], generatedAt: "", count: 0 };
  }
}

export async function fetchFreshJobs(options: {
  cache: RaycastTextCache;
  fetchFn?: FetchLike;
}) {
  const fetchFn = options.fetchFn ?? fetch;
  const jobsUrl = resolveJobsUrl();
  const url = new URL(jobsUrl);
  const jobs = new Map<string, RaycastJob>();
  let generatedAt = "";
  let offset = 0;
  for (let pageNumber = 0; ; pageNumber++) {
    if (pageNumber > 100) throw new Error("Too many jobs pages");
    const response = await fetchFn(url.href, {
      headers: { accept: "application/json" },
    });
    if (!response.ok)
      throw new Error(`Jobs feed responded with ${response.status}`);
    const page = parseJobsFeed(await response.text(), { requireEntries: true });
    if (
      page.count !== page.entries.length ||
      (offset > 0 && !page.entries.length)
    ) {
      throw new Error("Incomplete jobs page");
    }
    if (offset === 0) generatedAt = page.generatedAt;
    for (const job of page.entries) {
      if (!jobs.has(job.slug)) jobs.set(job.slug, job);
    }
    if (page.nextOffset === undefined) break;
    if (
      page.nextOffset !== offset + page.entries.length ||
      page.nextOffset <= offset ||
      page.nextOffset > 10000
    ) {
      throw new Error("Invalid jobs page offset");
    }
    offset = page.nextOffset;
    url.searchParams.set("offset", String(offset));
  }
  // Only replace the last complete snapshot after every page has arrived.
  const feed = {
    entries: Array.from(jobs.values()),
    generatedAt,
    count: jobs.size,
  };
  options.cache.set(jobsCacheKey(jobsUrl), JSON.stringify(feed));
  return feed;
}
