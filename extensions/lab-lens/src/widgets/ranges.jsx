import React from "react";
import {
  getPreferenceValues,
  Widget,
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { labs, rows, search } from "../data.mjs";
import { panelKey } from "../directory.mjs";
import { references } from "../references.mjs";
import { qualitative } from "../qualitative.mjs";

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
const presets = {
  core: labs.slice(0, 6).map((lab) => lab.id),
  renal: ["Na", "K", "Urea", "Cr", "Cl"],
  liver: ["ALP", "Alb", "Bili", "ALT", "AST", "GGT"],
  thyroid: ["TSH", "FT4", "FT3"],
};

function widgetRows(panel, customTests = "") {
  const entries =
    panel === "custom"
      ? (customTests || "")
          .split(/[,;\n]/)
          .map((x) => x.trim().toLowerCase().replace(/\s+/g, " "))
          .filter(Boolean)
      : (presets[panel] || presets.core).map((id) => id.toLowerCase());
  const items = new Map();
  function addLab(lab) {
    for (const row of rows(lab)) {
      const title =
        lab.id + (lab.f ? (row.label === "Adult male" ? " M" : " F") : "");
      items.set(title, {
        title,
        subtitle: (lab.guide ? "Guide · " : "") + row.range,
        test: lab.id,
      });
    }
  }
  for (const [index, key] of entries.entries()) {
    const lab = labs.find((x) => x.keys.includes(key));
    if (lab) {
      addLab(lab);
      continue;
    }
    const group = panelKey(key);
    if (group) {
      const members = search(group).items?.filter(Boolean);
      if (members?.length) {
        members.forEach(addLab);
        continue;
      }
    }
    const note =
      references.find(([, name]) => name.toLowerCase() === key) ||
      references.find(([, , , , aliases]) => aliases === key);
    const topic = qualitative.find((x) => x.keys.includes(key));
    const name = note?.[1] || topic?.name;
    if (name) {
      items.set(name, {
        title: name,
        subtitle: note ? "View reference" : "Qualitative · View guide",
        test: name,
      });
    } else {
      const title = "Check item " + (index + 1);
      items.set(title, {
        title,
        subtitle: "Unknown test · Edit widget settings",
      });
    }
  }
  if (!items.size)
    return [
      {
        title: "Add tests in Widget Settings",
        subtitle: "Custom tests · Hb, Na, TSH",
      },
    ];
  return [...items.values()];
}

export default function Ranges() {
  const { panel, customTests } = getPreferenceValues();
  return (
    <Widget.List
      isLoading={false}
      layout={Widget.List.Layout.Rows}
      actions={actions()}
    >
      {widgetRows(panel, customTests).map(({ title, subtitle, test }) => (
        <Widget.List.Item
          key={title}
          id={title}
          title={title}
          subtitle={subtitle}
          actions={actions(test)}
        />
      ))}
    </Widget.List>
  );
}
