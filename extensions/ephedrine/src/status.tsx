import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { JSX, useCallback, useEffect, useState } from "react";
import { findProblem, HOMEPAGE, Problem, readStatus, send } from "./ephedrine";
import {
  agentsText,
  clock,
  hasReset,
  headlineText,
  leavingText,
  links,
  RowAction,
  rowActions,
  since,
  Status,
  timeLeft,
  Usage,
  usagePace,
  waitingFor,
} from "./lib";

export default function Command() {
  const [status, setStatus] = useState<Status | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(new Date());

  const refresh = useCallback(async () => {
    const next = await readStatus();
    // Not running: is it there at all, and new enough to say what it does?
    setProblem(next ? null : await findProblem().catch(() => null));
    setStatus(next);
    setNow(new Date());
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = (link: string) => async () => {
    if (await send(link)) setTimeout(refresh, 600);
  };

  if (!loading && !status) {
    return (
      <List>
        <List.EmptyView
          icon={problem ? Icon.Download : Icon.Moon}
          title={problem?.title ?? "Ephedrine isn't running"}
          description={problem?.message ?? "Open it to keep your Mac awake while coding agents work."}
          actions={
            <ActionPanel>
              {problem ? (
                <>
                  <Action.CopyToClipboard title={problem.copyTitle} content={problem.command} />
                  <Action.OpenInBrowser title="Open Ephedrine on GitHub" url={HOMEPAGE} />
                </>
              ) : (
                <Action
                  title="Open Ephedrine"
                  icon={Icon.Power}
                  onAction={async () => {
                    if (await send(links.settings, undefined, true)) setTimeout(refresh, 1500);
                  }}
                />
              )}
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const stay = status?.stayAwake;
  const stayText = stay?.indefinite ? "Until turned off" : stay?.until ? timeLeft(stay.until, now) : "Off";
  const actions: Record<RowAction, JSX.Element> = {
    settings: (
      <Action
        key="settings"
        title="Open Ephedrine Settings"
        icon={Icon.Gear}
        onAction={() => send(links.settings, undefined, true)}
      />
    ),
    stay60: <Action key="stay60" title="Stay Awake for 1 Hour" icon={Icon.Clock} onAction={act(links.stayAwake(60))} />,
    stay30: (
      <Action key="stay30" title="Stay Awake for 30 Minutes" icon={Icon.Clock} onAction={act(links.stayAwake(30))} />
    ),
    stayOn: (
      <Action key="stayOn" title="Stay Awake Until Turned off" icon={Icon.Sun} onAction={act(links.stayAwake(0))} />
    ),
    add30: <Action key="add30" title="Add 30 Minutes" icon={Icon.Plus} onAction={act(links.add(30))} />,
    add60: <Action key="add60" title="Add 1 Hour" icon={Icon.Plus} onAction={act(links.add(60))} />,
    endStay: <Action key="endStay" title="End Stay Awake" icon={Icon.XMarkCircle} onAction={act(links.stayAwakeOff)} />,
    away: (
      <Action
        key="away"
        title={status?.away ? "I'm Back" : "I'm Leaving"}
        icon={status?.away ? Icon.Person : Icon.Footprints}
        onAction={act(links.away(status?.away ? "off" : "on"))}
      />
    ),
    keepAwake: (
      <Action
        key="keepAwake"
        title={status?.enabled ? "Pause Keep Awake for Agents" : "Resume Keep Awake for Agents"}
        icon={Icon.Power}
        onAction={() =>
          status?.enabled
            ? send(links.keepAwake("off"), "Keep awake for agents is off", true)
            : act(links.keepAwake("on"))()
        }
      />
    ),
  };
  const panel = (row: "info" | "stay" | "leaving") => (
    <ActionPanel>{rowActions(row, stay ?? null).map((a) => actions[a])}</ActionPanel>
  );

  return (
    <List isLoading={loading} searchBarPlaceholder="Search what Ephedrine is doing">
      {status?.waiting?.length ? (
        <List.Section title="Needs You">
          {status.waiting.map((w, i) => (
            <List.Item
              key={`${w.agent}-${w.since}-${i}`}
              icon={{ source: Icon.Bell, tintColor: Color.Yellow }}
              title={w.folder ? `${w.agent} in ${w.folder}` : w.agent}
              subtitle={waitingFor(w.kind)}
              accessories={[{ text: since(w.since, now) }]}
              actions={panel("info")}
            />
          ))}
        </List.Section>
      ) : null}
      {status && (
        <List.Section title="Now">
          <List.Item
            icon={{
              source: status.keepingAwake ? Icon.Sun : Icon.Moon,
              tintColor: status.keepingAwake ? Color.Orange : Color.SecondaryText,
            }}
            title={headlineText(status, now)}
            subtitle={status.detail ?? undefined}
            accessories={[{ text: `Ephedrine ${status.version}` }]}
            actions={panel("info")}
          />
          <List.Item icon={Icon.Clock} title="Stay Awake" accessories={[{ text: stayText }]} actions={panel("stay")} />
          <List.Item
            icon={Icon.Terminal}
            title="Coding agents"
            subtitle={status.workingAgents.length ? status.workingAgents.join(", ") : undefined}
            accessories={[{ text: agentsText(status) }]}
            actions={panel("info")}
          />
          <List.Item
            icon={status.away ? Icon.Footprints : Icon.Person}
            title="I'm Leaving"
            subtitle={status.away ? undefined : leavingText(status.stayAwake)}
            accessories={[{ text: status.away ? "On" : "Off" }]}
            actions={panel("leaving")}
          />
        </List.Section>
      )}
      {status?.usage?.length ? (
        <List.Section title="Usage">
          {status.usage.map((u) => (
            <UsageItem key={u.label} usage={u} now={now} actions={panel("info")} />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

/** Red from 90%, yellow from 70%, like the bars in Ephedrine's menu. */
function usageColor(percent: number): Color {
  return percent >= 90 ? Color.Red : percent >= 70 ? Color.Yellow : Color.Orange;
}

function UsageItem(props: { usage: Usage; now: Date; actions: List.Item.Props["actions"] }) {
  const { usage, now } = props;
  const pace = usagePace(usage, now);
  const accessories: List.Item.Accessory[] = [];
  // The old percent says nothing about the new window.
  if (hasReset(usage, now)) {
    return (
      <List.Item
        icon={getProgressIcon(0, Color.Orange)}
        title={usage.label}
        accessories={[{ text: "Just reset" }]}
        actions={props.actions}
      />
    );
  }
  if (pace?.runsOutAt) {
    accessories.push({
      tag: { value: `Out by ${clock(pace.runsOutAt, now)}`, color: Color.Red },
      tooltip: "At this pace, before it resets",
    });
  }
  if (usage.resetsAt) accessories.push({ text: `Resets ${clock(new Date(usage.resetsAt), now)}` });
  accessories.push({ text: { value: `${Math.round(usage.percent)}%`, color: usageColor(usage.percent) } });
  return (
    <List.Item
      icon={getProgressIcon(Math.min(usage.percent, 100) / 100, usageColor(usage.percent))}
      title={usage.label}
      subtitle={pace?.nowText}
      accessories={accessories}
      actions={props.actions}
    />
  );
}
