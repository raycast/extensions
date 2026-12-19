import { Action, ActionPanel, Icon, List, popToRoot, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { buildFormaUrl, fileCountLabel, FORMAT_GROUPS, getFinderPaths, openInForma } from "./lib/forma";

const GROUP_ICONS: Record<string, Icon> = {
  Video: Icon.Video,
  Images: Icon.Image,
  Audio: Icon.Music,
  Archives: Icon.Box,
};

export default function Command() {
  const { data: paths = [], isLoading, revalidate } = usePromise(getFinderPaths);
  const noSelection = !isLoading && paths.length === 0;

  async function convert(to: string, title: string) {
    if (await openInForma(buildFormaUrl("convert", paths, { to }))) {
      await showHUD(`Converting to ${title} in Forma`);
      await popToRoot();
    }
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={paths.length ? `Convert ${fileCountLabel(paths.length)}` : "Convert Selected Files"}
      searchBarPlaceholder="Pick a target format"
    >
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
        FORMAT_GROUPS.map((group) => (
          <List.Section key={group.title} title={group.title}>
            {group.formats.map((format) => (
              <List.Item
                key={format.value}
                icon={GROUP_ICONS[group.title] ?? Icon.Document}
                title={format.title}
                subtitle={`.${format.value}`}
                keywords={[format.value, group.title]}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Convert to ${format.title}`}
                      icon={Icon.Switch}
                      onAction={() => convert(format.value, format.title)}
                    />
                    <Action title="Refresh Selection" icon={Icon.ArrowClockwise} onAction={revalidate} />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}
