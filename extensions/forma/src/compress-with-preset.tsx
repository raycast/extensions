import { Action, ActionPanel, Icon, List, popToRoot, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { buildFormaUrl, fileCountLabel, getFinderPaths, openInForma, PRESETS, Preset } from "./lib/forma";

export default function Command() {
  const { data: paths = [], isLoading, revalidate } = usePromise(getFinderPaths);
  const noSelection = !isLoading && paths.length === 0;

  async function compress(preset: Preset) {
    if (await openInForma(buildFormaUrl("compress", paths, { preset }))) {
      await showHUD("Compressing in Forma");
      await popToRoot();
    }
  }

  return (
    <List isLoading={isLoading} navigationTitle="Compress with Preset" searchBarPlaceholder="Pick a preset">
      {noSelection ? (
        <List.EmptyView
          icon={Icon.Finder}
          title="Select files in Finder first"
          description="Then run this command again, or refresh."
          actions={
            <ActionPanel>
              <Action title="Refresh Selection" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : (
        <List.Section title="Presets" subtitle={paths.length ? fileCountLabel(paths.length) : undefined}>
          {PRESETS.map((preset) => (
            <List.Item
              key={preset.value}
              icon={Icon.Minimize}
              title={preset.title}
              subtitle={preset.subtitle}
              actions={
                <ActionPanel>
                  <Action
                    title={`Compress (${preset.title})`}
                    icon={Icon.Minimize}
                    onAction={() => compress(preset.value)}
                  />
                  <Action title="Refresh Selection" icon={Icon.ArrowClockwise} onAction={revalidate} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
