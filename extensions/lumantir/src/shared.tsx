import {
  Action,
  ActionPanel,
  Cache,
  Color,
  Detail,
  Icon,
  Keyboard,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { KEY_URL, Lumantir, Report, World, arrow, levelName, levelPlace } from "./lumantir";
import { ACCENT, LIVE, errorToMarkdown, reportToMarkdown, riskColor, worldToMarkdown } from "./format";

const cache = new Cache({ namespace: "lumantir" });
/** Identical answers are reused for 10 minutes: the entry plan allows 50 requests a day and 5 a minute. */
const TTL_MS = 10 * 60_000;

interface Preferences {
  apiKey: string;
}

export function client(): Lumantir {
  const { apiKey } = getPreferenceValues<Preferences>();
  return new Lumantir({ apiKey, userAgent: "raycast-lumantir/0.1.0", cacheTtlMs: 0 });
}

type Answer = { type: "world"; world: World } | { type: "report"; report: Report };

/** Run once, or reuse the stored answer when it is younger than 10 minutes. */
async function cached(key: string, fresh: boolean, run: () => Promise<Answer>): Promise<Answer> {
  if (!fresh) {
    const hit = cache.get(key);
    if (hit) {
      try {
        const { at, answer } = JSON.parse(hit) as { at: number; answer: Answer };
        if (Date.now() - at < TTL_MS) return answer;
      } catch {
        // stale or broken entry: ask again
      }
    }
  }
  const answer = await run();
  cache.set(key, JSON.stringify({ at: Date.now(), answer }));
  return answer;
}

export function AnswerView(props: {
  cacheKey: string;
  run: (lm: Lumantir) => Promise<Answer>;
  navigationTitle: string;
}) {
  const [fresh, setFresh] = useState(false);
  const { isLoading, data, error, revalidate } = usePromise(
    (key: string, f: boolean) => cached(key, f, () => props.run(client())),
    [props.cacheKey, fresh],
  );

  const markdown = error
    ? errorToMarkdown(error.message)
    : !data
      ? ""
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
      navigationTitle={props.navigationTitle}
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
            onAction={() => (fresh ? revalidate() : setFresh(true))}
          />
          {markdown ? <Action.CopyToClipboard title="Copy as Markdown" content={markdown} /> : null}
          <Action.OpenInBrowser title="Get a Key" url={KEY_URL} icon={{ source: Icon.Key, tintColor: Color.Orange }} />
          <Action title="Set API Key" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}
