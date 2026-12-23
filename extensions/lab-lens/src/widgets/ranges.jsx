import React from "react";
import {
  getPreferenceValues,
  Widget,
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { labs, rows } from "../data.mjs";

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
  const ids = {
    renal: "Na K Urea Cr Cl",
    liver: "ALP Alb Bili ALT AST GGT",
    thyroid: "TSH FT4 FT3",
  }[panel];
  const selected = ids
    ? ids.split(" ").map((id) => labs.find((x) => x.id === id))
    : labs.slice(0, 6);
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={actions()}
    >
      {selected.flatMap((lab) =>
        rows(lab).map((row) => {
          const label =
            lab.id + (lab.f ? (row.label === "Adult male" ? " M" : " F") : "");
          return (
            <Widget.List.Item
              key={label}
              id={label}
              title={label}
              subtitle={row.range}
              actions={actions(lab.id)}
            />
          );
        }),
      )}
    </Widget.List>
  );
}
