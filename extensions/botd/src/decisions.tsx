import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useShell } from "./live.ts";
import { ErrorView, Reconnecting, SessionView, decisionActions, decisionTitle } from "./views.tsx";

export default function Decisions() {
  const { data: shell, error } = useShell();
  if (error && !shell) return <ErrorView error={error} />;
  const decisions = shell?.decisions ?? [];
  return (
    <List isLoading={!shell} searchBarPlaceholder="Search decisions">
      <Reconnecting error={error} />
      <List.EmptyView icon={Icon.CheckCircle} title="Nothing is waiting on you" />
      {decisions.map((d) => {
        const session = shell?.threads.find((t) => t.id === d.thread);
        const project = shell?.projects.find((p) => p.id === d.project);
        return (
          <List.Item
            key={d.request}
            icon={{
              source: d.details.kind === "approval" ? Icon.Lock : Icon.QuestionMarkCircle,
              tintColor: Color.Orange,
            }}
            title={decisionTitle(d.details)}
            subtitle={session?.title}
            accessories={[
              { text: project?.title },
              ...(d.details.kind === "approval" ? [{ tag: d.details.action }] : []),
            ]}
            actions={
              <ActionPanel>
                {decisionActions(d)}
                {session && (
                  <Action.Push icon={Icon.Eye} title="Show Session" target={<SessionView session={session} />} />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
