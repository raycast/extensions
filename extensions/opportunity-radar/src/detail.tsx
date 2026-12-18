import { Color, environment, Icon, List } from "@raycast/api";
import { palette } from "./icons";
import { Story, trackTitle } from "./stories";

// Raycast treats backslash-escaped brackets and parentheses as math.
export function plain(s: string) {
  return s
    .replace(/[\\`*_{}<>#+.!|~&-]/g, "\\$&")
    .replaceAll("[", "&#91;")
    .replaceAll("]", "&#93;");
}

function clean(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)|!Image\b/gi, "")
    .replace(/\[([^\]]*)\]\(https?:\/\/[^)]*\)/gi, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/(\p{Extended_Pictographic})\1+/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function shorten(text: string, limit: number) {
  if (text.length <= limit) return text;
  const start = text.slice(0, limit);
  return (
    (start.replace(/\s+\S*$/, "").replace(/[,;:–—-]+$/, "") || start) + "…"
  );
}

// Prefer a complete sentence. Public excerpts may end in the middle of a word.
function excerpt(text: string) {
  const sentence = text.match(/^.{45,175}?[.!?。！？](?=\s|$)/u)?.[0];
  return sentence || shorten(text, 158);
}

function copy(post: Story) {
  let title = clean(post.headline) || post.source;
  let body = clean(post.summary);
  // X has no separate headline. Preserve dialogue breaks and avoid a wall of bold text.
  if (post.source === "X" && body && post.summary.startsWith(post.headline)) {
    const dialogue = body.split(/\s+(?=Me: )/);
    if (dialogue.length > 2) {
      return [
        "### " + plain(shorten(dialogue[0], 90)),
        ...dialogue.slice(1, 4).map((line) => "- " + plain(shorten(line, 48))),
      ].join("\n");
    }
    const lead = body.match(/^.{12,88}?[.!?](?=\s|$)/u)?.[0];
    if (!lead) return "> " + plain(excerpt(body));
    title = lead;
    body = body.slice(lead.length).trim();
  } else if (body.startsWith(title)) {
    body = body.slice(title.length).trim();
  }
  if (post.channel === "requests") {
    // Skip greetings and duplicate notices when the request is explicit.
    const problem = body.match(
      /(?:^|[.!?:]\s+)((?:currently\b|at the moment\b|right now\b|please\b|I would like\b).+)/i,
    );
    if (problem) body = problem[1];
    body = body.replace(/:\s*1\.\s.*$/, "…");
    if (title.length > 85)
      title = title
        .replace(/\s+\([^()]*\)/g, "")
        .replace(/^Add the ability to (\w)/i, (_, c: string) =>
          c.toUpperCase(),
        );
  }
  if (post.channel === "repos" && post.product) title = post.product;
  const heading = "## " + plain(shorten(title, 106));
  if (!body) return heading;
  const quote = post.source === "Reddit" || post.source === "X";
  return heading + "\n\n" + (quote ? "> " : "") + plain(excerpt(body));
}

const Metadata = List.Item.Detail.Metadata;
const metrics = {
  likes: Icon.Heart,
  points: Icon.ArrowUp,
  reactions: Icon.ThumbsUp,
  comments: Icon.SpeechBubble,
  replies: Icon.SpeechBubble,
  reposts: Icon.ArrowLeftRight,
};

function activityTags(parts: string[]) {
  return parts.flatMap((part) => {
    const metric = part.match(
      /^([\d,]+) (likes|points|comments|reactions|replies|reposts)$/,
    );
    if (!metric || metric[1] === "0") return [];
    const [, value, unit] = metric;
    const noun =
      value === "1" ? (unit === "replies" ? "reply" : unit.slice(0, -1)) : unit;
    return [
      <Metadata.TagList.Item
        key={unit}
        icon={metrics[unit as keyof typeof metrics]}
        color={
          unit === "points"
            ? Color.Orange
            : unit === "likes"
              ? Color.Red
              : unit === "replies" || unit === "comments"
                ? Color.Blue
                : Color.SecondaryText
        }
        text={value + " " + noun}
      />,
    ];
  });
}

// Only public counts and fixed captions go into the local graphic. The title,
// description, repository name and source link stay native and selectable.
function chart(post: Story, parts: string[]) {
  const repo = post.channel === "repos";
  const count = (name: string) =>
    parts.find((p) => p.endsWith(" " + name))?.match(/^[\d,]+/)?.[0];
  const cells: [string, string][] = [];
  if (post.rank && Number.isSafeInteger(post.rank))
    cells.push([
      repo
        ? "Trending rank"
        : post.section === "Yesterday’s Winners"
          ? "Yesterday’s rank"
          : "Today’s rank",
      "#" + post.rank,
    ]);
  if (repo) {
    const stars = count("stars");
    const today = count("stars today");
    if (stars) cells.push(["Total stars", stars]);
    if (today) cells.push(["Stars today", "+" + today]);
  } else {
    const points = count("points");
    const comments = count("comments");
    if (post.section === "Launching Today") cells.push(["Launch", "Today"]);
    if (points) cells.push(["Points", points]);
    if (comments) cells.push(["Comments", comments]);
  }
  if (cells.length < 2) return "";
  const theme = environment.appearance;
  const accent = palette[post.channel][theme];
  const ink = theme === "dark" ? "#f6f6fa" : "#202026";
  const muted = theme === "dark" ? "#bbbcc4" : "#60606c";
  const width = 432 / cells.length;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="432" height="72" font-family="-apple-system, Segoe UI, sans-serif">
    <rect width="432" height="72" rx="12" fill="${accent}" fill-opacity=".08"/>
    ${cells
      .map(
        ([label, value], i) => `<g transform="translate(${i * width},0)">
      ${i ? `<path d="M0 15v42" stroke="${accent}" stroke-opacity=".22"/>` : ""}
      <text x="16" y="26" font-size="12" fill="${muted}">${label}</text>
      <text x="16" y="54" font-size="21" font-weight="600" fill="${i === 0 ? accent : ink}">${value}</text>
    </g>`,
      )
      .join("")}
  </svg>`;
  const alt = cells.map(([label, value]) => label + " " + value).join(" · ");
  return `![${plain(alt)}](data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")})`;
}

export function storyDetail(
  post: Story,
  overlap: string[],
  actions: {
    track?: () => void;
    compare?: () => void;
    count: number;
  },
) {
  const repo = post.channel === "repos";
  const launch = post.channel === "launches";
  const parts = post.activity.split(" · ");
  const graphic = repo || launch ? chart(post, parts) : "";
  const tags = graphic ? [] : activityTags(parts);
  const language =
    repo &&
    parts.find(
      (p) =>
        /^[a-z][a-z +#.-]{0,25}$/i.test(p) &&
        p !== post.section &&
        p !== "New to the chart" &&
        p !== "Original post",
    );
  const issue =
    post.channel === "requests" && post.url.match(/\/issues\/(\d+)/)?.[1];
  const link = repo
    ? post.headline
    : issue
      ? post.byline + " #" + issue
      : post.byline;
  return (
    <List.Item.Detail
      markdown={[copy(post), graphic].filter(Boolean).join("\n\n")}
      metadata={
        <Metadata>
          {overlap.length > 0 && (
            <Metadata.TagList title="In common">
              {overlap.slice(0, 3).map((term) => (
                <Metadata.TagList.Item
                  key={term}
                  text={term}
                  color={Color.Blue}
                />
              ))}
            </Metadata.TagList>
          )}
          {language && (
            <Metadata.Label title="Language" text={language} icon={Icon.Code} />
          )}
          {launch && post.sourceChecked && (
            <Metadata.Label
              title="Leaderboard checked"
              text={new Date(post.sourceChecked).toLocaleString()}
              icon={Icon.Clock}
            />
          )}
          {tags.length > 0 && (
            <Metadata.TagList title="Activity">{tags}</Metadata.TagList>
          )}
          {(actions.compare || actions.track) && (
            <Metadata.TagList title="Explore">
              {actions.compare && (
                <Metadata.TagList.Item
                  icon={Icon.MagnifyingGlass}
                  text={
                    actions.count +
                    (actions.count === 1 ? " related post" : " related posts")
                  }
                  color={Color.Blue}
                  onAction={actions.compare}
                />
              )}
              {actions.track && (
                <Metadata.TagList.Item
                  icon={Icon.Plus}
                  text={trackTitle(post)}
                  color={palette[post.channel]}
                  onAction={actions.track}
                />
              )}
            </Metadata.TagList>
          )}
          <Metadata.Separator />
          <Metadata.Link
            title={
              repo
                ? "Repository"
                : issue
                  ? "Issue"
                  : launch
                    ? "Launch"
                    : "Original post"
            }
            text={link}
            target={post.url}
          />
        </Metadata>
      }
    />
  );
}
