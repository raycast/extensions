import {
  Action,
  ActionPanel,
  Color,
  Detail,
  Icon,
  Keyboard,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise, withCache } from "@raycast/utils";
import { createHash } from "node:crypto";
import { KEY_URL, Lumantir, Report, World, arrow, levelName, levelPlace } from "./lumantir";
import {
  ACCENT,
  LIVE,
  Query,
  errorToMarkdown,
  loadingMarkdown,
  queryLabel,
  reportToMarkdown,
  riskColor,
  worldToMarkdown,
} from "./format";

/** Identical answers are reused for 10 minutes: the entry plan allows 50 requests a day and 5 a minute. */
const MAX_AGE_MS = 10 * 60_000;

function apiKey(): string {
  return getPreferenceValues<Preferences>().apiKey;
}

/** A short, non-secret tag of the current key (first 8 hex chars of its SHA-256), so cached answers never cross keys. */
function keyTag(): string {
  return createHash("sha256").update(apiKey()).digest("hex").slice(0, 8);
}

export function client(): Lumantir {
  return new Lumantir({ apiKey: apiKey(), userAgent: "raycast-lumantir/0.1.0", cacheTtlMs: 0 });
}

type Answer = { type: "world"; world: World } | { type: "report"; report: Report };

/**
 * Ask Lumantir. The cache key is built from the arguments only: kind, arg and the key tag (never the key itself).
 * The key is read from the preferences inside, so it is not stored.
 */
const answer = withCache(
  async ({ kind, arg }: { kind: Query["kind"]; arg: string; keyTag: string }): Promise<Answer> => {
    const lm = client();
    if (kind === "now") return { type: "world", world: await lm.now() };
    if (kind === "whatif") return { type: "report", report: await lm.whatif(arg) };
    if (kind === "watch") return { type: "report", report: await lm.watch(arg) };
    return { type: "report", report: await lm.worry(arg) };
  },
  { maxAge: MAX_AGE_MS },
);

export function AnswerView(props: { query: Query }) {
  const { kind } = props.query;
  const arg = props.query.kind === "now" ? "" : props.query.arg;
  const label = queryLabel(props.query);
  const { isLoading, data, error, revalidate } = usePromise(
    (k: Query["kind"], a: string, tag: string) => answer({ kind: k, arg: a, keyTag: tag }),
    [kind, arg, keyTag()],
  );

  const markdown = error
    ? errorToMarkdown(error.message, label)
    : !data
      ? loadingMarkdown(label)
      : data.type === "world"
        ? worldToMarkdown(data.world)
        : reportToMarkdown(data.report);

  const world = data?.type === "world" ? data.world : null;
  const metadata = world ? (
    <Detail.Metadata>
      <Detail.Metadata.TagList title="Risk">
        <Detail.Metadata.TagList.Item
          text={`${world.riskLevel ?? "?"}/${world.riskOf} ${world.riskName}`}
          color={riskColor(world.riskLevel)}
        />
      </Detail.Metadata.TagList>
      {world.levels
        .filter((l) => l.level !== null)
        .map((l) => (
          <Detail.Metadata.Label
            key={l.id + l.where}
            title={levelName(l) || levelPlace(l) || "Level"}
            text={`${l.level}/10 ${l.label}${levelName(l) && levelPlace(l) ? ` · ${levelPlace(l)}` : ""}`}
          />
        ))}
      {world.warChancePct !== null ? (
        <Detail.Metadata.Label title="3 months" text={`${arrow(world.warArrow)} (${world.warChancePct}%)`} />
      ) : null}
      <Detail.Metadata.Separator />
      <Detail.Metadata.TagList title="Status">
        <Detail.Metadata.TagList.Item text="● live" color={LIVE} />
      </Detail.Metadata.TagList>
      <Detail.Metadata.Link title="Lumantir" target="https://lumantir.com" text="lumantir.com" />
    </Detail.Metadata>
  ) : undefined;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={metadata}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Open Lumantir"
            url="https://lumantir.com"
            icon={{ source: Icon.Globe, tintColor: ACCENT }}
          />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              // Skip the 10-minute reuse: drop the stored answers and ask again.
              answer.clearCache();
              revalidate();
            }}
          />
          {markdown ? <Action.CopyToClipboard title="Copy as Markdown" content={markdown} /> : null}
          <Action.OpenInBrowser title="Get a Key" url={KEY_URL} icon={{ source: Icon.Key, tintColor: Color.Orange }} />
          <Action title="Set API Key" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
