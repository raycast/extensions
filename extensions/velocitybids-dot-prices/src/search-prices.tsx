import { Action, ActionPanel, List, Icon } from "@raycast/api";
import { useState } from "react";
import data from "./data.json";
import { citation, filterRows } from "./benchmark";

export default function Command() {
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const rows = filterRows(data, kind, query);
  return (
    <List
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search a state, item or unit, such as AR asphalt"
      searchBarAccessory={
        <List.Dropdown tooltip="Benchmark" onChange={setKind}>
          <List.Dropdown.Item title="All Benchmarks" value="" />
          <List.Dropdown.Item title="Winning Unit Prices" value="Price" />
          <List.Dropdown.Item title="Annual Changes" value="Annual change" />
          <List.Dropdown.Item title="Public Bid Spreads" value="Bid spread" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title="No Published Benchmark"
        description="Try another state or unit, or select All Benchmarks."
      />
      {rows.map((row) => (
        <List.Item
          key={[row.kind, row.code, row.item, row.unit].join("/")}
          icon={row.unit ? Icon.Coins : Icon.BarChart}
          title={row.code + " · " + row.item}
          subtitle={row.unit || row.kind}
          accessories={[
            { text: row.median, tooltip: "Median · " + row.period },
            { tag: row.band, tooltip: "P25 to P75 · " + row.sample },
          ]}
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Estimate Citation"
                content={citation(row)}
              />
              <Action.OpenInBrowser
                title="Open Full State Benchmarks"
                url={row.url}
              />
              <Action.CopyToClipboard
                title="Copy Median"
                content={row.median}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
