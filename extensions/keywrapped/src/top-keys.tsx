import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { keepCounting } from "./lib/counter";
import { load, Period, PERIODS } from "./lib/data";
import { full, keycap, keyName, total } from "./lib/keys";
import { SetupAction, setupMessage } from "./lib/setup";

export default function TopKeys() {
  const [period, setPeriod] = useCachedState<Period>("period", "today");
  const { data, isLoading, error, revalidate } = usePromise(load, [period]);
  const { data: status, isLoading: isChecking, revalidate: recheck } = usePromise(keepCounting);
  const setup = setupMessage(status);

  const counts = data?.counts ?? {};
  const days = data?.days || 1;
  const sum = total(counts);
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[1] ?? 1;

  const refresh = () => {
    recheck();
    revalidate();
  };

  return (
    <List
      isLoading={isLoading || isChecking}
      searchBarPlaceholder="Find a key"
      searchBarAccessory={
        <List.Dropdown tooltip="Period" value={period} onChange={(p) => setPeriod(p as Period)}>
          {PERIODS.map((p) => (
            <List.Dropdown.Item key={p.id} title={p.title} value={p.id} />
          ))}
        </List.Dropdown>
      }
    >
      <List.EmptyView
        icon={Icon.Keyboard}
        title={error ? "Couldn't read your counts" : (setup?.title ?? "No keys here yet")}
        description={error?.message ?? setup?.description ?? "New presses show up when you pause typing."}
        actions={
          (error || setup) && (
            <ActionPanel>
              {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={refresh} />}
              <SetupAction status={status} onDone={refresh} />
            </ActionPanel>
          )
        }
      />
      <List.Section title={`${full(sum)} presses`} subtitle={`${ranked.length} different keys`}>
        {ranked.map(([k, n], i) => (
          <List.Item
            key={k}
            icon={keycap(k, n, top)}
            title={keyName(k)}
            subtitle={`#${i + 1}`}
            keywords={k.split("_")}
            accessories={[
              { text: `${((100 * n) / sum).toFixed(1)}%`, tooltip: "Share of all presses" },
              ...(days > 1 ? [{ text: `${full(n / days)} per day`, tooltip: "On days you typed" }] : []),
              { tag: full(n), tooltip: "Presses" },
            ]}
            actions={
              <ActionPanel>
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
                <Action.CopyToClipboard title="Copy Count" content={String(n)} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
