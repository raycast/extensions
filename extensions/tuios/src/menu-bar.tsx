import { Color, Icon, Keyboard, launchCommand, LaunchType, MenuBarExtra, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { jumpTo } from "./terminal";
import { Agent, cleanName, isResumable, isUnreadDone, isWaiting, listAgents, resumeAgent } from "./tuios";

const MAX = 60;
const clip = (s: string) => (s.length > MAX ? `${s.slice(0, MAX - 1)}…` : s);
const oneLine = (s: string) => (s || "").replace(/\s+/g, " ").trim();
const newestFirst = (x: Agent, y: Agent) => y.agent_state_at - x.agent_state_at;

function ago(ns: number): string {
  if (!ns) return "";
  const s = Math.max(0, Math.round((Date.now() - ns / 1e6) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

async function act(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e) {
    await showHUD(`${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export default function Command() {
  const { data: agents, isLoading, error } = useCachedPromise(() => listAgents(), [], { keepPreviousData: true });
  const all = agents ?? [];
  const needs = all.filter(isWaiting).sort(newestFirst);
  const resume = all.filter(isResumable).sort(newestFirst);
  const review = all.filter(isUnreadDone).sort(newestFirst);
  const working = all.filter((a) => a.state === "working" && !isWaiting(a)).sort(newestFirst);

  const item = (a: Agent, icon: MenuBarExtra.Item.Props["icon"], note: string) => (
    <MenuBarExtra.Item
      key={a.window_id}
      icon={icon}
      title={cleanName(a.name) || a.window_id.slice(0, 8)}
      subtitle={clip(`  ${ago(a.agent_state_at)}  ${note}`)}
      tooltip={oneLine(a.message) || `${a.session} · tab ${a.workspace}`}
      onAction={() => act("Could not jump", () => jumpTo(a))}
    />
  );

  return (
    <MenuBarExtra
      isLoading={isLoading}
      icon={{
        source: needs.length ? Icon.CircleFilled : Icon.Circle,
        tintColor: needs.length ? Color.Orange : undefined,
      }}
      title={needs.length ? String(needs.length) : undefined}
      tooltip={`${needs.length} need you · ${review.length} to review · ${working.length} working`}
    >
      {error && !agents && <MenuBarExtra.Item title="tuios is not answering" subtitle={clip(`  ${error.message}`)} />}
      {needs.length > 0 && (
        <MenuBarExtra.Section title={`Needs you  ${needs.length}`}>
          {needs.map((a) => item(a, { source: Icon.CircleFilled, tintColor: Color.Orange }, oneLine(a.message)))}
        </MenuBarExtra.Section>
      )}
      {review.length > 0 && (
        <MenuBarExtra.Section title={`Ready for review  ${review.length}`}>
          {review.map((a) => item(a, { source: Icon.Checkmark, tintColor: Color.Green }, oneLine(a.message)))}
        </MenuBarExtra.Section>
      )}
      {working.length > 0 && (
        <MenuBarExtra.Section title={`Working  ${working.length}`}>
          {working.map((a) => item(a, { source: Icon.CircleProgress50, tintColor: Color.Blue }, oneLine(a.message)))}
        </MenuBarExtra.Section>
      )}
      {resume.length > 0 && (
        <MenuBarExtra.Section title={`Stopped, can resume  ${resume.length}`}>
          {resume.map((a) => (
            <MenuBarExtra.Item
              key={a.window_id}
              icon={{ source: Icon.RotateClockwise, tintColor: Color.Purple }}
              title={cleanName(a.name) || a.window_id.slice(0, 8)}
              subtitle="  Resume"
              onAction={() =>
                act("Could not resume", async () => {
                  await resumeAgent(a);
                  await jumpTo(a);
                })
              }
            />
          ))}
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="All Agents…"
          icon={Icon.List}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() =>
            act("Could not open agents", () => launchCommand({ name: "agents", type: LaunchType.UserInitiated }))
          }
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
