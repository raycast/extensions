import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReportActions } from "./actions";
import { getHistory } from "./rtk";
import { exact, outputChange, tokenCount, type Entry } from "./stats";

function changeTooltip(entry: Entry) {
  if (!entry.input) return "No input tokens to compare";
  const change = outputChange(entry);
  return (
    change.value + (change.increased ? " output increase" : " output reduction")
  );
}

export default function CommandHistory() {
  const { data, isLoading, error, revalidate } = usePromise(getHistory, [], {
    onError: () => undefined,
  });
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Search recent command types…"
    >
      {!error && data?.length ? (
        <List.Section title="Recent Commands" subtitle="Arguments hidden">
          {data.map((entry) => (
            <List.Item
              key={entry.id}
              title={entry.command}
              icon={Icon.Terminal}
              subtitle={
                exact.format(entry.input) + " → " + exact.format(entry.output)
              }
              accessories={[
                {
                  text: {
                    value: tokenCount(entry.saved),
                    color: entry.saved < 0 ? Color.Orange : Color.Green,
                  },
                  tooltip: changeTooltip(entry),
                },
                { date: new Date(entry.timestamp) },
              ]}
              actions={<ReportActions refresh={revalidate} history />}
            />
          ))}
        </List.Section>
      ) : (
        !isLoading && (
          <List.EmptyView
            icon={error ? Icon.ExclamationMark : Icon.Clock}
            title={error ? "History Unavailable" : "No Recent Commands"}
            description={
              error?.message ?? "Run a command such as rtk ls in Terminal."
            }
            actions={
              <ReportActions refresh={revalidate} history setup={!!error} />
            }
          />
        )
      )}
    </List>
  );
}
