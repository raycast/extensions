import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { usePromise } from "@raycast/utils";
import { LayoffRow, daysAgo, foxapis } from "./lib";

export default function Command() {
  const [state, setState] = useState("");
  const st = state.trim().toUpperCase();
  const valid = st === "" || /^[A-Z]{2}$/.test(st);
  const { data, isLoading, error } = usePromise(
    (s: string) =>
      foxapis<{ rows: LayoffRow[] }>("/v1/layoffs/list", {
        query: { date_from: daysAgo(14), limit: "20", state: s },
      }),
    [valid ? st : ""],
  );
  const rows = data?.rows ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Two-letter state to follow one state, for example CA"
      onSearchTextChange={setState}
      throttle
    >
      <List.EmptyView
        title={error ? "Could not search" : "No new records"}
        description={error ? error.message : "Nothing found in the last 14 days, and nothing was charged."}
        icon={Icon.MagnifyingGlass}
      />
      {rows.map((r, i) => (
        <List.Item
          key={r.accession ?? `${i}`}
          title={r.company ?? "Unnamed filer"}
          subtitle={r.kind ?? r.form ?? ""}
          accessories={[{ text: r.date ?? "" }]}
          actions={
            <ActionPanel>
              {r.source_url && <Action.OpenInBrowser title="Open Source" url={r.source_url} />}
              <Action.OpenInBrowser title="See Prices" url="https://foxapis.com/pricing?ref=raycast" />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
