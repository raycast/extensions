import { Action, ActionPanel, Alert, confirmAlert, getPreferenceValues, Icon, Keyboard, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import fs from "node:fs";
import { useEffect, useState } from "react";
import { clearHistory, formatColors, removeFromHistory } from "swift:../swift";
import { COLOR_TEMPLATES, colorTemplate, HISTORY_FILE } from "./magnifier";

// Written by the helper on every copy, newest first; see HistoryEntry in Color.swift.
type Entry = { r: number; g: number; b: number; date: number };
type Item = { entry: Entry; text: string; hex: string; formats: string[] };

// Shown in the detail panel and the Copy As menu.
const FORMATS: [string, string][] = [
  ["HEX", COLOR_TEMPLATES.hex],
  ["RGB", COLOR_TEMPLATES.rgb],
  ["HSL", COLOR_TEMPLATES.hsl],
  ["HSB", COLOR_TEMPLATES.hsb],
  ["OKLCH", COLOR_TEMPLATES.oklch],
  ["OKLAB", COLOR_TEMPLATES.oklab],
  ["Display P3", COLOR_TEMPLATES.p3],
];

// Only the helper writes this file (see updateHistory in Color.swift); it saves atomically,
// so it can't be read half-written.
function readHistory(): Entry[] {
  if (!fs.existsSync(HISTORY_FILE)) return [];
  return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
}

async function loadItems(): Promise<Item[]> {
  const entries = readHistory();
  if (entries.length === 0) return [];
  const templates = [colorTemplate(getPreferenceValues<Preferences>()), "#{HEX}", ...FORMATS.map(([, t]) => t)];
  const values = await formatColors(
    entries.map(({ r, g, b }) => [r, g, b]),
    templates,
  );
  return entries.map((entry, i) => {
    const [text, hex, ...formats] = values[i];
    return { entry, text, hex, formats };
  });
}

export default function Command() {
  const { data: items, isLoading, error, revalidate } = usePromise(loadItems);
  const [showingDetail, setShowingDetail] = useState(false);
  // White shapes in assets/, matching the Lens Shape setting.
  const swatch = `swatch-${getPreferenceValues<Preferences>().shape}.png`;

  useEffect(() => {
    // The lens may save colors while this list is open. watchFile (polling) survives
    // the helper's atomic writes, which replace the file.
    fs.watchFile(HISTORY_FILE, { interval: 500 }, () => revalidate());
    return () => fs.unwatchFile(HISTORY_FILE);
  }, []);

  async function remove(item: Item) {
    const confirmed = await confirmAlert({
      title: "Remove this color?",
      primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await removeFromHistory(HISTORY_FILE, item.entry.date);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't remove the color" });
    }
    revalidate();
  }

  async function clear() {
    const confirmed = await confirmAlert({
      title: "Clear all recent colors?",
      primaryAction: { title: "Clear", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await clearHistory(HISTORY_FILE);
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't clear recent colors" });
    }
    revalidate();
  }

  return (
    <List
      searchBarPlaceholder="Search recent colors"
      isLoading={isLoading}
      isShowingDetail={showingDetail && !!items?.length}
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load recent colors"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
              <Action
                title="Clear Recent Colors"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.RemoveAll}
                onAction={clear}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.EyeDropper}
          title="No recent colors"
          description="Turn on the lens with Toggle Magnifier, then copy a color with the Copy Color shortcut or a click."
        />
      )}
      {items?.map((item) => (
        <List.Item
          key={item.entry.date}
          // A swatch in the lens shape, in the exact color (no contrast adjustment).
          icon={{ source: swatch, tintColor: { light: item.hex, dark: item.hex, adjustContrast: false } }}
          title={item.text}
          keywords={[item.hex, ...item.formats]}
          accessories={[{ date: new Date(item.entry.date) }]}
          detail={
            <List.Item.Detail
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.TagList title="Color">
                    <List.Item.Detail.Metadata.TagList.Item text={item.hex} color={item.hex} />
                  </List.Item.Detail.Metadata.TagList>
                  {FORMATS.map(([name], i) => (
                    <List.Item.Detail.Metadata.Label key={name} title={name} text={item.formats[i]} />
                  ))}
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label title="Copied" text={new Date(item.entry.date).toLocaleString()} />
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard content={item.text} />
              <Action.Paste content={item.text} />
              <ActionPanel.Submenu title="Copy as…" icon={Icon.Clipboard} shortcut={Keyboard.Shortcut.Common.Copy}>
                {FORMATS.map(([name], i) => (
                  <Action.CopyToClipboard key={name} title={name} content={item.formats[i]} />
                ))}
              </ActionPanel.Submenu>
              <Action
                title={showingDetail ? "Hide Details" : "Show Details"}
                icon={Icon.Sidebar}
                shortcut={{ modifiers: ["cmd"], key: "d" }}
                onAction={() => setShowingDetail(!showingDetail)}
              />
              <ActionPanel.Section>
                <Action
                  title="Remove Color"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  onAction={() => remove(item)}
                />
                <Action
                  title="Clear Recent Colors"
                  icon={Icon.XMarkCircle}
                  style={Action.Style.Destructive}
                  shortcut={Keyboard.Shortcut.Common.RemoveAll}
                  onAction={clear}
                />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
