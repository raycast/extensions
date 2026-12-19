import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useState } from "react";
import { usePromise } from "@raycast/utils";
import { FormDRow, daysAgo, foxapis, usd } from "./lib";

export default function Command() {
  const [state, setState] = useState("");
  const st = state.trim().toUpperCase();
  const valid = st === "" || /^[A-Z]{2}$/.test(st);
  const { data, isLoading, error, revalidate } = usePromise(
    (s: string) =>
      foxapis<{ rows: FormDRow[] }>("/v1/raises/form-d/list", {
        query: { date_from: daysAgo(3), limit: "20", state: s },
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
        title={!valid ? "Type two letters" : error ? "Could not search" : "No new filings"}
        description={
          !valid
            ? "A state is two letters, for example CA. Clear the box to see every state."
            : error
              ? error.message
              : "Nothing found in the last 3 days, and nothing was charged."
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
      {rows.map((r) => (
        <List.Item
          key={r.accession}
          title={r.issuer ?? r.accession}
          subtitle={[r.city, r.state].filter(Boolean).join(", ")}
          accessories={[{ text: usd(r.offering_usd) }, { text: r.filed ?? "" }]}
          actions={
            <ActionPanel>
              {r.source_url && <Action.OpenInBrowser title="Open Filing" url={r.source_url} />}
              <Action.CopyToClipboard title="Copy Accession Number" content={r.accession} />
              <Action.OpenInBrowser title="See Prices" url="https://foxapis.com/pricing?ref=raycast" />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
