import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { frontPage, selectTab, type Space } from "../orb";
import { hud, problem, run, spaces } from "../run";
import { useLive } from "./live";

type Shown = { space: Space; frontId: string | null } | string;

async function load(): Promise<Shown> {
  const listed = await spaces();
  if (typeof listed === "string") return listed;
  const space = listed.find((s) => s.current);
  if (!space) return "No Orb window is open";
  const output = await run(frontPage);
  return { space, frontId: problem(output, "") ? null : (JSON.parse(output) as { id: string }).id };
}

function host(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function TabsWidget() {
  const { data, error, isLoading, revalidate } = useLive(load);
  const shown = error || typeof data === "string" || !data ? undefined : data;
  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={
          error
            ? "Could not reach Orb"
            : typeof data === "string"
              ? data
              : shown
                ? `No tabs in ${shown.space.name}`
                : "Asking Orb"
        }
      />
      {(shown?.space.tabs ?? []).slice(0, 12).map((tab) => (
        <Widget.List.Item
          key={tab.id}
          id={tab.id}
          title={tab.title}
          subtitle={host(tab.url)}
          icon={tab.id === shown?.frontId ? Icon.Eye : Icon.Globe}
          actions={
            <ActionPanel>
              <Action
                title="Switch to Tab"
                icon={Icon.Switch}
                onAction={() => hud(selectTab, () => "", tab.spaceId, tab.id).then(revalidate)}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
