import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { useEffect, useState } from "react";
import { BrelloActions } from "./components/BrelloActions";
import { ProblemView } from "./components/ProblemView";
import { helper, size } from "./lib/brello";
import { ProcessRow, problemOf, readers } from "./lib/helper";

/** How often the list is read again while it is open. */
const EVERY_MS = 5000;

/** The app's own icon when the process is an app in the Applications folder, else a quiet symbol. */
function iconFor(row: ProcessRow): List.Item.Props["icon"] {
  for (const folder of ["/Applications", "/System/Applications", "/Applications/Utilities"]) {
    const app = `${folder}/${row.name}.app`;
    if (existsSync(app)) return { fileIcon: app };
  }
  return Icon.Gear;
}

function cpuTint(percent: number): Color | undefined {
  if (percent >= 80) return Color.Red;
  if (percent >= 40) return Color.Yellow;
  return undefined;
}

export default function TopProcesses() {
  const [sort, setSort] = useState<"cpu" | "memory">("cpu");
  const { data, error, isLoading, revalidate } = useCachedPromise(
    (by: "cpu" | "memory") => readers.processes(helper(), by),
    [sort],
    { keepPreviousData: true },
  );

  useEffect(() => {
    const timer = setInterval(revalidate, EVERY_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter processes"
      searchBarAccessory={
        <List.Dropdown tooltip="Sort By" value={sort} onChange={(value) => setSort(value as "cpu" | "memory")}>
          <List.Dropdown.Item title="CPU" value="cpu" icon={Icon.Gauge} />
          <List.Dropdown.Item title="Memory" value="memory" icon={Icon.MemoryChip} />
        </List.Dropdown>
      }
    >
      <List.Section
        title={sort === "cpu" ? "Using the Most CPU" : "Using the Most Memory"}
        subtitle="Read every 5 seconds"
      >
        {(data ?? []).map((row) => (
          <List.Item
            key={row.pid}
            title={row.name}
            icon={iconFor(row)}
            keywords={[String(row.pid)]}
            accessories={[
              ...(row.kind === "AI agent" ? [{ tag: { value: "AI agent", color: Color.Purple } }] : []),
              {
                text: { value: `${row.cpuPercent.toFixed(1)}% CPU`, color: cpuTint(row.cpuPercent) },
                tooltip: "Percent of one core",
              },
              { text: size(row.memoryBytes), tooltip: "Memory" },
            ]}
            actions={
              <ActionPanel>
                <BrelloActions openTitle="Quit in Brello" onReload={revalidate} />
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy Name"
                    content={row.name}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                  <Action.CopyToClipboard title="Copy Process ID" content={String(row.pid)} />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
