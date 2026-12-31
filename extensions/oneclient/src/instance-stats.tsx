import { Action, ActionPanel, Detail, environment, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { Install } from "./install-content";
import { Instance } from "./instances";
import { KIND_TITLES, KINDS } from "./jar";
import { ContentList } from "./manage-content";
import { getContent } from "./packages";
import { gameDir } from "./paths";
import { shortcut } from "./shortcuts";
import { countStats, drawDashboard, getSessions } from "./stats";
import { MainActions, useInstances } from "./use-instances";

const RANGES = [7, 14, 30];

async function getData(instance: Instance) {
  const [sessions, content] = await Promise.all([getSessions(instance), getContent([instance])]);
  const counts = KINDS.flatMap((kind) => {
    const on = content.filter((c) => c.kind === kind && c.enabled).length;
    return on ? [`${on} ${KIND_TITLES[kind].toLowerCase()}${on === 1 ? "" : "s"}`] : [];
  });
  return { name: instance.name, sessions, counts };
}

const plain = (key: Keyboard.KeyEquivalent): Keyboard.Shortcut => ({ modifiers: [], key });

export function InstanceStats({ instance: first }: { instance: Instance }) {
  const [instance, setInstance] = useState(first);
  const [range, setRange] = useState(1);
  const [ago, setAgo] = useState(0);
  const { data, error, isLoading, revalidate } = usePromise(getData, [instance], { onError: () => {} });
  const { data: all, begin, cancel, end } = useInstances();
  const status = all?.find((s) => s.instance.id === instance.id);
  const active = all?.some((s) => s.busy);
  const pid = status?.game?.pid;
  useEffect(() => void revalidate(), [pid, revalidate]);

  const days = RANGES[range];
  const picture =
    data &&
    drawDashboard({
      ...data,
      stats: countStats(data.sessions, days),
      selected: days - 1 - ago,
      dark: environment.appearance === "dark",
    });
  const move = (by: number) => setAgo((now) => Math.max(0, Math.min(days - 1, now + by)));
  const zoom = (next: number) => {
    if (!RANGES[next]) return;
    setRange(next);
    setAgo((now) => Math.min(now, RANGES[next] - 1));
  };
  const next = all && all.length > 1 && all[(all.findIndex((s) => s === status) + 1) % all.length].instance;

  return (
    <Detail
      navigationTitle={instance.name}
      isLoading={isLoading || active}
      markdown={
        error
          ? `# Could Not Read Stats\n\n${error.message}`
          : picture && `![](data:image/svg+xml;base64,${Buffer.from(picture).toString("base64")})`
      }
      actions={
        <ActionPanel>
          {status?.canAct ? (
            <MainActions status={status} begin={begin} cancel={cancel} end={end} />
          ) : (
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          )}
          <ActionPanel.Section title="Chart">
            <Action title="Older Day" icon={Icon.ArrowLeft} shortcut={plain("arrowLeft")} onAction={() => move(1)} />
            <Action title="Newer Day" icon={Icon.ArrowRight} shortcut={plain("arrowRight")} onAction={() => move(-1)} />
            <Action
              title="Show More Days"
              icon={Icon.ArrowUp}
              shortcut={plain("arrowUp")}
              onAction={() => zoom(range + 1)}
            />
            <Action
              title="Show Fewer Days"
              icon={Icon.ArrowDown}
              shortcut={plain("arrowDown")}
              onAction={() => zoom(range - 1)}
            />
            {next && (
              <Action
                title={`Show ${next.name}`}
                icon={Icon.Switch}
                shortcut={plain("tab")}
                onAction={() => setInstance(next)}
              />
            )}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action.Push
              title="Manage Content"
              icon={Icon.Box}
              shortcut={shortcut("m")}
              target={<ContentList instance={instance} />}
              onPop={revalidate}
            />
            <Action.Push
              title="Install Content"
              icon={Icon.Download}
              shortcut={shortcut("i")}
              target={<Install instance={instance} />}
              onPop={revalidate}
            />
            <Action.Open title="Open Folder" icon={Icon.Folder} target={gameDir(instance.folder_name, instance.kind)} />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
