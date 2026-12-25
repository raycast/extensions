import React, { useState } from "react";
import {
  getPreferenceValues,
  Widget,
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { labs, rows, search } from "../data.mjs";

function actions(test = "") {
  return (
    <ActionPanel>
      <Action
        title="Open Lab Results"
        onAction={() =>
          launchCommand({
            name: "labs",
            type: LaunchType.UserInitiated,
            context: { test },
          })
        }
      />
    </ActionPanel>
  );
}
export default function Ranges() {
  const { panel } = getPreferenceValues();
  const [page, setPage] = useState(0);
  const presets = {
    renal: "Na K Urea Cr Cl",
    liver: "ALP Alb Bili ALT AST GGT",
    thyroid: "TSH FT4 FT3",
  };
  const selected = Object.hasOwn(presets, panel)
    ? presets[panel].split(" ").map((id) => labs.find((lab) => lab.id === id))
    : search("fbc").items;
  const items = selected.filter(Boolean).flatMap((lab) =>
    rows(lab).map((row) => ({
      title: lab.id + (lab.f ? (row.label === "Adult male" ? " M" : " F") : ""),
      subtitle: row.range,
      test: lab.id,
    })),
  );
  const size = items.length > 12 ? 11 : 12;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = page % pages;
  const next = (current + 1) % pages;
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={actions()}
    >
      <Widget.EmptyState
        title="No Ranges Available"
        subtitle="Choose a panel in Widget Settings."
      />
      {items
        .slice(current * size, (current + 1) * size)
        .map(({ title, subtitle, test }) => (
          <Widget.List.Item
            key={title}
            id={title}
            title={title}
            subtitle={subtitle}
            actions={actions(test)}
          />
        ))}
      {pages > 1 && (
        <Widget.List.Item
          id="change-page"
          title={next ? "Next page" : "First page"}
          subtitle={`Page ${current + 1} of ${pages}`}
          actions={
            <ActionPanel>
              <Action title="Change Page" onAction={() => setPage(next)} />
            </ActionPanel>
          }
        />
      )}
    </Widget.List>
  );
}
