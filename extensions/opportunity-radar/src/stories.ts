export const sources = ["Reddit", "X", "GitHub", "Product Hunt"] as const;
export type Source = (typeof sources)[number];
export const channels = {
  pain: {
    title: "Pain Points",
    description: "Frustrations with existing tools",
  },
  switching: {
    title: "Switching",
    description: "People looking for alternatives",
  },
  repos: {
    title: "Breakout Repos",
    description: "Trending on GitHub",
  },
  launches: {
    title: "New Launches",
    description: "Product Hunt daily leaders",
  },
  requests: {
    title: "Feature Requests",
    description: "Ideas from open GitHub issues",
  },
};
export type Channel = keyof typeof channels;

export type Story = {
  id: string;
  channel: Channel;
  source: Source;
  title: string;
  headline: string;
  byline: string;
  age?: string;
  activity: string;
  summary: string;
  insight: string;
  topics: string[];
  product?: string;
  url: string;
  section?: string;
  rank?: number;
  change?: number;
  debut?: boolean;
  growth?: number;
  sourceChecked?: number;
  stale?: boolean;
  partial?: boolean;
  published?: string;
};

export function ageOf(published?: string) {
  const minutes = Math.floor(
    (Date.now() - Date.parse(published ?? "")) / 60000,
  );
  if (!Number.isFinite(minutes) || minutes < 0) return;
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
  return Math.floor(minutes / 1440) + "d ago";
}

export function storyBadge(post: Story) {
  if (post.channel === "repos") {
    if (post.rank) return "Rank #" + post.rank;
    return post.partial ? "Pick" : post.source;
  }
  if (post.channel === "launches") {
    if (post.section === "Yesterday’s Winners" && post.rank)
      return "Yesterday #" + post.rank;
    if (post.rank) return "Today #" + post.rank;
    if (post.section === "Launching Today") return "Today";
  }
  if (!post.age) return post.source;
  return post.channel === "requests" ? "Updated " + post.age : post.age;
}

export function storyTooltip(post: Story) {
  if (post.channel === "launches" && post.sourceChecked) {
    const checked = new Date(post.sourceChecked).toLocaleString();
    return [
      post.byline,
      storyBadge(post) + " (Pacific day) as of " + checked,
      post.activity,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  const timestamp =
    post.channel === "repos" && post.rank && post.sourceChecked
      ? "Daily rank #" +
        post.rank +
        " as of " +
        new Date(post.sourceChecked).toLocaleString()
      : post.published && post.age
        ? (post.channel === "requests" ? "Updated " : "Posted ") +
          new Date(post.published).toLocaleString()
        : post.section;
  return [post.byline, timestamp, post.activity].filter(Boolean).join(" · ");
}

export function openTitle(story: Story) {
  if (story.channel === "repos") return "Open Repository";
  if (story.channel === "requests") return "Open Issue";
  return "Open on " + story.source;
}

export function trackTitle(story: Story) {
  if (story.channel === "repos") return "Track Repository";
  if (story.channel === "launches") return "Track This Product";
  return story.channel === "requests"
    ? "Track Similar Issues"
    : "Track Similar Posts";
}
