import React, { useState, useEffect } from "react";
import {
  getPreferenceValues,
  Widget,
  LocalStorage,
  Action,
  ActionPanel,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import { widgetKey, widgetRows } from "../widgetData.mjs";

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
  const { panel, customTests } = getPreferenceValues();
  const custom = panel === "custom";
  const [saved, setSaved] = useState(undefined);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (!custom) return;
    let active = true;
    let timer;
    async function load() {
      const value = await LocalStorage.getItem(widgetKey).catch(
        () => undefined,
      );
      if (!active) return;
      setSaved(value ?? customTests ?? "");
      timer = setTimeout(load, 2000);
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [custom, customTests]);
  const list = saved ?? customTests ?? "";
  const items = widgetRows(panel, list);
  const editing = custom && !list.trim();
  const edit = (
    <ActionPanel>
      <Action
        title="Edit Custom Tests"
        onAction={() => openLabs({ editWidget: true, tests: list })}
      />
    </ActionPanel>
  );
  const capacity = custom && !editing ? 11 : 12;
  const size = items.length > capacity ? capacity - 1 : capacity;
  const pages = Math.ceil(items.length / size);
  const current = page % pages;
  const visible = items.slice(current * size, (current + 1) * size);
  if (custom && !editing)
    visible.unshift({ title: "Edit custom tests", edit: true });
  if (pages > 1)
    visible.push({
      title: current === pages - 1 ? "First page" : "Next page",
      subtitle: "Page " + (current + 1) + " of " + pages,
      next: true,
    });
  return (
    <Widget.List
      isLoading={custom && saved === undefined && customTests === undefined}
      layout={Widget.List.Layout.Rows}
      actions={custom ? edit : actions()}
    >
      {visible.map(({ title, subtitle, test, edit: editor, next }) => (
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
            ) : editor || (custom && !test) ? (
              edit
            ) : (
              actions(test)
            )
          }
        />
      ))}
    </Widget.List>
  );
}
