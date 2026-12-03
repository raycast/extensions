import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { PickerLoadError } from "./picker-load-error";
import { changeDockSize, getPickerDockSize } from "./utils";

const percentages = Array.from({ length: 101 }, (_, percent) => percent);

export default function Command() {
  const { data: size, isLoading, error, revalidate } = usePromise(getPickerDockSize);
  if (error) {
    return (
      <PickerLoadError title="Could Not Load Dock Size" error={error} isLoading={isLoading} onRetry={revalidate} />
    );
  }
  const percent = size?.percent;
  const sizeAccessory = size?.current ? { icon: Icon.Checkmark, text: "Current" } : { text: "Last Known" };
  const quickPicks = percentages.filter((p) => p % 10 === 0 && p !== percent);
  if (percent != null) quickPicks.unshift(percent);
  const sections = [
    { title: "Quick Picks", sizes: quickPicks, subtitle: size && !size.current ? "DockLock is busy" : undefined },
    { title: "Other Sizes", sizes: percentages.filter((p) => p % 10 !== 0 && p !== percent) },
  ];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search Dock sizes from 0% to 100%">
      {size === undefined && <List.EmptyView title="Reading Dock size..." />}
      {size &&
        sections.map(({ title, sizes, subtitle }) => (
          <List.Section key={title} title={title} subtitle={subtitle}>
            {sizes.map((value) => (
              <List.Item
                key={value}
                id={String(value)}
                title={`${value}%`}
                accessories={value === percent ? [sizeAccessory] : []}
                actions={
                  <ActionPanel>
                    <Action
                      title={`Set Dock Size to ${value}%`}
                      icon={Icon.Checkmark}
                      onAction={() => changeDockSize(value)}
                    />
                    <Action
                      title="Refresh Current Size"
                      icon={Icon.RotateClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={revalidate}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}
