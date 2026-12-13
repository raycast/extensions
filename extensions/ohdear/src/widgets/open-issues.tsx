import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useWidget } from "../components/widget";
import { ohdearUrl } from "../oauth";
import { issueList, selectSites } from "../utils/widget-data";

export default function OpenIssues() {
  const { result, isLoading, failure, actions, updated } = useWidget("open-issues", async (sites, settings) => {
    return issueList(selectSites(sites, settings), settings);
  });
  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={isLoading} actions={actions}>
      <Widget.EmptyState
        title={failure?.title ?? result?.title ?? "Open Issues"}
        subtitle={
          failure?.subtitle ??
          (result ? `${result.count} ${result.count === 1 ? "monitor" : "monitors"} · ${updated}` : undefined)
        }
      />
      {result?.issues.map((issue) => {
        const warning = issue.priority === 2;
        return (
          <Widget.List.Item
            key={issue.id}
            id={issue.id}
            title={issue.title}
            icon={{
              source: warning ? Icon.ExclamationMark : Icon.XMarkCircle,
              tintColor: warning ? Color.Orange : Color.Red,
            }}
            accessories={[
              {
                text: {
                  value: `${issue.snoozed ? "Snoozed · " : ""}${issue.label}`,
                  color: warning ? Color.Orange : Color.Red,
                },
                tooltip: issue.summary,
              },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Check Report" url={issue.url} />
              </ActionPanel>
            }
          />
        );
      })}
      {result?.healthy?.map((monitor) => (
        <Widget.List.Item
          key={`monitor-${monitor.id}`}
          id={`monitor-${monitor.id}`}
          title={monitor.title}
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          accessories={[{ text: { value: monitor.label, color: Color.Green } }]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Monitor" url={`${ohdearUrl}/monitors/${monitor.id}/active-checks`} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
