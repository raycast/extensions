// The numbers behind a card, for Raycast AI: glancecard's own models, cut to what answers questions.
import type { StarHistory } from "glancecard";
import { isStale, keptCard, profileOf, readCard, repoOf, reviewOf, type Card, type Target } from "./cards";

/** The kept card while it is fresh, a new read otherwise. */
export async function freshCard(target: Target): Promise<Card> {
  const kept = keptCard(target);
  return kept && !isStale(kept) ? kept : readCard(target);
}

const starsOf = (s: StarHistory | null) =>
  s && {
    total: s.total,
    last30Days: s.last30,
    lastYear: s.lastYear,
    bestWeek: s.best && { weekOf: s.best.day, stars: s.best.count },
    firstStar: s.first,
  };

export function profileStats(card: Card) {
  const m = profileOf(card);
  return {
    login: m.user.login,
    name: m.user.name,
    bio: m.user.bio,
    company: m.user.company,
    location: m.user.location,
    onGitHubSince: m.joinedYear,
    followers: m.user.followers.totalCount,
    following: m.user.following.totalCount,
    publicRepositories: m.repoCount,
    starsAcrossPublicRepositories: m.stars,
    forksOfPublicRepositories: m.forks,
    contributionsLastYear: m.calendar.totalContributions,
    commitsLastYear: m.commits,
    repositoriesContributedToLastYear: m.contributedRepos,
    pullRequests: m.counts.prs,
    mergedPullRequests: m.counts.merged,
    issuesOpened: m.counts.issues,
    mostStarred: m.topRepos.map((r) => ({
      name: r.name,
      stars: r.stargazerCount,
      language: r.primaryLanguage?.name ?? null,
    })),
    languagesByRepositories: m.languages.map((l) => ({ language: l.name, repositories: l.count })),
    starHistory: starsOf(m.starHistory),
    readAt: card.data.fetchedAt,
    url: `https://github.com/${m.user.login}`,
  };
}

export function repositoryStats(card: Card) {
  const m = repoOf(card);
  const r = m.repo;
  return {
    repository: r.nameWithOwner,
    description: r.description,
    homepage: r.homepageUrl,
    topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
    archived: r.isArchived,
    createdAt: r.createdAt,
    lastPushAt: r.pushedAt,
    daysSinceLastPush: m.idleDays,
    latestTag: m.latestTag,
    stars: r.stargazerCount,
    forks: r.forkCount,
    watchers: r.watchers.totalCount,
    openIssues: r.openIssues.totalCount,
    closedIssues: r.closedIssues.totalCount,
    openPullRequests: r.openPRs.totalCount,
    mergedPullRequests: r.mergedPRs.totalCount,
    license: r.licenseInfo?.spdxId ?? null,
    totalCommits: m.totalCommits,
    commitsLast30Days: m.last30,
    commitsLastYear: m.yearCommits,
    commitsLastYearIsCapped: m.capped,
    activeDaysLastYear: m.activeDays,
    currentStreakDays: m.streak,
    longestStreakDaysLastYear: m.longest,
    busiestWeekday: m.busiestDay,
    peakHour: m.peakHour,
    languages: m.languages.map((l) => ({ language: l.name, share: `${Math.round(l.share * 100)}%` })),
    essentials: Object.fromEntries(m.essentials.map((e) => [e.label, e.ok])),
    releases: m.releaseCount,
    latestReleases: m.releases.map((x) => ({ tag: x.tagName, on: x.day })),
    releaseDownloads: m.downloads,
    contributors: m.contributorCount,
    latestCommits: m.commits.map((c) => ({
      sha: c.abbreviatedOid,
      message: c.messageHeadline,
      on: c.day,
      author: c.author.name,
    })),
    starHistory: starsOf(m.stars),
    readAt: card.data.fetchedAt,
    url: `https://github.com/${r.nameWithOwner}`,
  };
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** The year card's numbers: what `glancecard year <login> --json` prints, without the calendar's days. */
export function yearStats(card: Card) {
  const m = reviewOf(card);
  return {
    login: m.user.login,
    name: m.user.name,
    year: m.year,
    soFar: !m.finished,
    from: `${m.year}-01-01`,
    through: m.through,
    days: m.elapsed,
    contributions: m.total,
    commits: m.commits,
    repositoriesCommittedTo: m.contributedRepos,
    pullRequests: m.prs,
    issues: m.issues,
    reviews: m.reviews,
    newRepositories: m.newRepos,
    releases: m.releases.count,
    repositoriesWithReleases: m.releases.repos,
    starsEarned: m.stars,
    activeDays: m.activeDays,
    longestStreak: m.longest,
    busiestDay: m.busiestDay && { on: m.busiestDay.day, contributions: m.busiestDay.count },
    busiestMonth: m.busiestMonth && { month: MONTHS[m.busiestMonth.month], contributions: m.busiestMonth.count },
    busiestWeekday: m.busiestWeekday && {
      weekday: WEEKDAYS[m.busiestWeekday.weekday],
      contributions: m.busiestWeekday.count,
    },
    months: m.months.filter((x) => !x.future).map((x) => ({ month: MONTHS[x.month], contributions: x.count })),
    topRepositories: m.topRepos.map((r) => ({
      repository: `${r.owner}/${r.name}`,
      commits: r.commits,
      language: r.primaryLanguage?.name ?? null,
    })),
    languagesByCommits: m.languages.map((l) => ({ language: l.name, commits: l.count })),
    readAt: card.data.fetchedAt,
    url: `https://github.com/${m.user.login}`,
  };
}
