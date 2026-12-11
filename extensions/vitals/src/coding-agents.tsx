import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError, measuredText } from "./lib/components";
import { appIcon, glyph, toolIcon } from "./lib/look";
import { AgentSession, Agents } from "./lib/types";
import {
  folderName,
  formatHours,
  formatMemory,
  formatPercent,
  openVitals,
  quitThroughVitals,
  tildePath,
  vitals,
} from "./lib/vitals";

/** What a session is doing, as Vitals' Agents tab says it. */
function state(session: AgentSession): { text: string; color: Color; waiting?: boolean } {
  const status = session.status ?? "";
  if (/wait|ask|permission|input/.test(status)) return { text: "Waiting for you", color: Color.Orange, waiting: true };
  if (/work|running|busy|think/.test(status) || /tool|think|writ/.test(session.doing ?? ""))
    return { text: "Working", color: Color.Green };
  if (/idle|done|finished/.test(status)) return { text: "Idle", color: Color.SecondaryText };
  return { text: status.replace(/_/g, " ") || "Running", color: Color.Blue };
}

export default function CodingAgentsCommand() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Agents>(["agents"]));
  if (error && !data) {
    return (
      <List>
        <VitalsError error={error} onRetry={revalidate} />
      </List>
    );
  }
  const sessions = data?.sessions ?? [];
  return (
    <List isLoading={isLoading} isShowingDetail={sessions.length > 0} searchBarPlaceholder="Filter by agent or project">
      <List.Section title="Running now" subtitle={measuredText(data?.measured_seconds_ago)}>
        {sessions.map((session) => {
          const now = state(session);
          return (
            <List.Item
              key={session.pid}
              title={folderName(session.project) || session.agent}
              icon={toolIcon(session.agent, appIcon(session.in, undefined, glyph("agents")))}
              keywords={[session.agent, session.project ?? "", session.title ?? "", session.in ?? ""]}
              accessories={[
                ...(now.waiting ? [{ text: { value: "waiting", color: Color.Orange } }] : []),
                { icon: { source: Icon.CircleFilled, tintColor: now.color }, tooltip: `${session.agent}: ${now.text}` },
              ]}
              detail={<AgentDetail session={session} state={now} />}
              actions={
                <ActionPanel>
                  <Action title="Open Agents in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("agents")} />
                  {session.project && <Action.ShowInFinder title="Show Project in Finder" path={session.project} />}
                  {session.project && (
                    <Action.Open
                      title="Open Project in Terminal"
                      target={session.project}
                      application="Terminal"
                      icon={Icon.Terminal}
                    />
                  )}
                  {session.session_id && (
                    <Action.CopyToClipboard title="Copy Session ID" content={session.session_id} />
                  )}
                  <Action
                    title="Stop Session"
                    icon={Icon.Stop}
                    style={Action.Style.Destructive}
                    onAction={async () =>
                      (await quitThroughVitals(
                        { pid: session.pid },
                        `${session.agent} in ${folderName(session.project)}`,
                      )) && revalidate()
                    }
                  />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {data && !sessions.length && (
        <List.EmptyView
          icon={glyph("agents")}
          title="No coding agent is running"
          description="Claude Code, Codex, Gemini CLI, Cursor and the rest show here while they run."
        />
      )}
    </List>
  );
}

function AgentDetail({ session, state }: { session: AgentSession; state: { text: string; color: Color } }) {
  const started = session.started ?? [];
  const markdown = [
    session.title ? `### ${session.title}` : "",
    started.length
      ? "**Started**\n\n" +
        started
          .slice(0, 12)
          .map(
            (p) =>
              `- \`${p.name}\` ${formatMemory(p.memory_mb)}${p.stuck ? " · stuck" : p.quiet_minutes ? ` · nothing for ${p.quiet_minutes}m` : ""}`,
          )
          .join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return (
    <List.Item.Detail
      markdown={markdown || undefined}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.TagList title="Now">
            <List.Item.Detail.Metadata.TagList.Item text={state.text} color={state.color} />
          </List.Item.Detail.Metadata.TagList>
          <List.Item.Detail.Metadata.Label
            title="Agent"
            text={session.agent}
            icon={toolIcon(session.agent, glyph("agents"))}
          />
          {session.doing && <List.Item.Detail.Metadata.Label title="Doing" text={session.doing.replace(/_/g, " ")} />}
          {session.project && (
            <List.Item.Detail.Metadata.Label title="Project" text={tildePath(session.project)} icon={Icon.Folder} />
          )}
          {session.in && (
            <List.Item.Detail.Metadata.Label
              title="In"
              text={session.in}
              icon={appIcon(session.in, undefined, Icon.AppWindow)}
            />
          )}
          <List.Item.Detail.Metadata.Label title="Running for" text={formatHours(session.running_hours)} />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="CPU, with what it started"
            text={formatPercent(session.cpu_percent_with_helpers)}
          />
          <List.Item.Detail.Metadata.Label
            title="Memory, with what it started"
            text={formatMemory(session.memory_mb_with_helpers)}
          />
          {session.ports?.length ? (
            <List.Item.Detail.Metadata.Label title="Ports" text={session.ports.join(", ")} />
          ) : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}
