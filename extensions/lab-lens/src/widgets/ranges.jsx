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

const panels = {
  core: search("fbc").items.map((lab) => lab.id),
  renal: ["Na", "K", "Urea", "Cr", "Cl"],
  liver: ["ALP", "Alb", "Bili", "ALT", "AST", "GGT"],
  thyroid: ["TSH", "FT4", "FT3"],
};

function openLabs(context) {
  return launchCommand({
    name: "labs",
    type: LaunchType.UserInitiated,
    context,
  });
}

function actions(test = "") {
  return (
    <ActionPanel>
      <Action title="Open Lab Results" onAction={() => openLabs({ test })} />
    </ActionPanel>
  );
}

export default function Ranges() {
  const { panel } = getPreferenceValues();
  const [page, setPage] = useState(0);
  const ids = Object.hasOwn(panels, panel) ? panels[panel] : panels.core;
  const items = ids.flatMap((id) => {
    const lab = labs.find((entry) => entry.id === id);
    return rows(lab).map((row) => ({
      title: id + (lab.f ? (row.label === "Adult male" ? " M" : " F") : ""),
      subtitle: row.range,
      test: id,
    }));
  });
  const size = items.length > 12 ? 11 : 12;
  const pages = Math.ceil(items.length / size);
  const current = page % pages;
  const visible = items.slice(current * size, (current + 1) * size);
  if (pages > 1)
    visible.push({
      title: current === pages - 1 ? "First page" : "Next page",
      subtitle: "Page " + (current + 1) + " of " + pages,
      next: true,
    });
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={actions()}
    >
      {visible.map(({ title, subtitle, test, next }) => (
        <Widget.List.Item
          key={title}
          id={title}
          title={title}
          subtitle={subtitle}
          actions={
            next ? (
              <ActionPanel>
                <Action
                  title="Change Page"
                  onAction={() => setPage((current + 1) % pages)}
                />
              </ActionPanel>
            ) : (
              actions(test)
            )
          }
        />
      ))}
    </Widget.List>
  );
}
