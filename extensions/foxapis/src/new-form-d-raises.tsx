import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import { usePromise } from "@raycast/utils";
import { FormDRow, daysAgo, foxapis, usd } from "./lib";

export default function Command() {
  const [state, setState] = useState("");
  const st = state.trim().toUpperCase();
  const valid = st === "" || /^[A-Z]{2}$/.test(st);
  const { data, isLoading, error } = usePromise(
    (s: string) =>
      foxapis<{ rows: FormDRow[] }>("/v1/raises/form-d/list", {
        query: { date_from: daysAgo(3), limit: "20", state: s },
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
        title={error ? "Could not search" : "No new filings"}
        description={error ? error.message : "Nothing found in the last 3 days, and nothing was charged."}
        icon={Icon.MagnifyingGlass}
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
