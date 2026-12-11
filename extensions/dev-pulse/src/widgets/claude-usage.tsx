import { Action, ActionPanel, Cache, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { join } from "node:path";
import { FileUsage, dayKey, listLogs, mergeDays, parseLog } from "../lib/claude-logs";
import { compact, errorMessage, expandHome } from "../lib/util";

type Prefs = { claudeDir?: string };

type Summary = {
  today: number;
  todayOutput: number;
  todayCacheRead: number;
  todaySessions: number;
  week: number;
  busiestDay: number;
  busiestDayKey: string;
};

const DAY = 24 * 60 * 60 * 1000;
const LOOKBACK_DAYS = 14;
const cache = new Cache({ namespace: "claude-usage" });

// Parsed results are cached per file and reused until the file's size or mtime changes.
async function parseCached(file: { path: string; mtimeMs: number; size: number }): Promise<FileUsage> {
  const key = file.path;
  const stamp = `${file.mtimeMs}:${file.size}`;
  const hit = cache.get(key);
  if (hit) {
    const parsed = JSON.parse(hit) as { stamp: string; days: FileUsage };
    if (parsed.stamp === stamp) return parsed.days;
  }
  const days = await parseLog(file.path);
  cache.set(key, JSON.stringify({ stamp, days }));
  return days;
}

async function loadUsage(projectsDir: string): Promise<Summary> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const since = start.getTime() - (LOOKBACK_DAYS - 1) * DAY;

  const files = await listLogs(projectsDir, since);
  const days = mergeDays(await Promise.all(files.map(parseCached)));

  const total = (d?: { input: number; output: number }) => (d ? d.input + d.output : 0);
  const todayKey = dayKey(new Date());
  const today = days.get(todayKey);

  let week = 0;
  for (let i = 0; i < 7; i++) week += total(days.get(dayKey(new Date(start.getTime() - i * DAY + DAY / 2))));

  let busiestDay = 0;
  let busiestDayKey = todayKey;
  for (const [key, d] of days) {
    if (key >= dayKey(new Date(since)) && total(d) > busiestDay) {
      busiestDay = total(d);
      busiestDayKey = key;
    }
  }

  return {
    today: total(today),
    todayOutput: today?.output ?? 0,
    todayCacheRead: today?.cacheRead ?? 0,
    todaySessions: today?.sessions.size ?? 0,
    week,
    busiestDay,
    busiestDayKey,
  };
}

export default function ClaudeUsage() {
  const prefs = getPreferenceValues<Prefs>();
  const claudeDir = expandHome(prefs.claudeDir, "~/.claude");
  const { data, isLoading, error, revalidate } = useCachedPromise(loadUsage, [join(claudeDir, "projects")]);

  const actions = (
    <ActionPanel>
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action.Open title="Open Claude Folder" target={claudeDir} icon={Icon.Folder} />
    </ActionPanel>
  );

  const todayFraction = data && data.busiestDay > 0 ? data.today / data.busiestDay : undefined;

  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      {error ? <Widget.EmptyState title="Couldn't read Claude logs" subtitle={errorMessage(error)} /> : null}
      {data && !error ? (
        <>
          <Widget.Stats.Item
            id="today"
            title="Today"
            value={compact(data.today)}
            fraction={todayFraction}
            color={Color.Orange}
            tooltip={`Input + cache writes + output. Ring compares today with your busiest day in the last ${LOOKBACK_DAYS} days (${data.busiestDayKey}: ${compact(data.busiestDay)}).`}
            actions={actions}
          />
          <Widget.Stats.Item
            id="output"
            title="Output Today"
            value={compact(data.todayOutput)}
            color={Color.Purple}
            tooltip="Tokens Claude generated today, thinking included"
            actions={actions}
          />
          <Widget.Stats.Item
            id="week"
            title="Last 7 Days"
            value={compact(data.week)}
            color={Color.Blue}
            tooltip="Input + cache writes + output over the last 7 days, today included"
            actions={actions}
          />
          <Widget.Stats.Item
            id="sessions"
            title="Sessions Today"
            value={String(data.todaySessions)}
            color={Color.Green}
            tooltip={`${compact(data.todayCacheRead)} cache-read tokens today (not counted above)`}
            actions={actions}
          />
        </>
      ) : null}
    </Widget.Stats>
  );
}
