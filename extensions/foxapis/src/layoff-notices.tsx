import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useState } from "react";
import { usePromise } from "@raycast/utils";
import { LayoffRow, daysAgo, foxapis } from "./lib";

export default function Command() {
  const [state, setState] = useState("");
  const st = state.trim().toUpperCase();
  const valid = st === "" || /^[A-Z]{2}$/.test(st);
  const { data, isLoading, error, revalidate } = usePromise(
    (s: string) =>
      foxapis<{ rows: LayoffRow[] }>("/v1/layoffs/list", {
        query: { date_from: daysAgo(14), limit: "20", state: s },
      }),
    [st],
    // A half-typed state ("C") never searches: it would drop the filter and spend credits on every state.
    { execute: valid },
  );
  const rows = valid ? (data?.rows ?? []) : [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Two-letter state to follow one state, for example CA"
      onSearchTextChange={setState}
      throttle
    >
      <List.EmptyView
        title={!valid ? "Type two letters" : error ? "Could not search" : "No new records"}
        description={
          !valid
            ? "A state is two letters, for example CA. Clear the box to see every state."
            : error
              ? error.message
              : "Nothing found in the last 14 days, and nothing was charged."
        }
        icon={Icon.MagnifyingGlass}
        actions={
          error && valid ? (
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          ) : undefined
        }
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
