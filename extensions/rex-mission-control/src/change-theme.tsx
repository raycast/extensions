import { Action, ActionPanel, Color, Grid, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { appAction } from "./lib/rex";
import { copyError } from "./lib/setup";
import { Appearance, loadThemes, Theme } from "./lib/themes";

const SLOTS: Record<Appearance, { title: string; section: string; icon: Icon }> = {
  light: { title: "Light Theme", section: "Light Themes", icon: Icon.Sun },
  dark: { title: "Dark Theme", section: "Dark Themes", icon: Icon.Moon },
};

/** Rex's themes as previews, to choose the one Rex uses in light or dark appearance */
export default function Command() {
  const [slot, setSlot] = useState<Appearance>("light");
  const { data, isLoading, mutate } = useCachedPromise(loadThemes, [], { keepPreviousData: true });
  const order: Appearance[] = slot === "light" ? ["light", "dark"] : ["dark", "light"];

  const use = async (theme: Theme, appearance: Appearance) => {
    const toast = await showToast({ style: Toast.Style.Animated, title: `Switching to ${theme.name}` });
    try {
      await mutate(appAction(`client.setting.themes.${appearance}.palette`, { value: theme.id }), {
        optimisticUpdate: (state) => state && { ...state, [appearance]: theme.id },
      });
      toast.style = Toast.Style.Success;
      toast.title = `${theme.name} Is Rex's ${SLOTS[appearance].title}`;
    } catch (error) {
      await toast.hide();
      await showFailureToast(error, {
        title: `Couldn't Switch to ${theme.name}`,
        primaryAction: copyError(error),
      });
    }
  };

  return (
    <Grid
      columns={4}
      aspectRatio="3/2"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      searchBarPlaceholder={`Search themes for the ${SLOTS[slot].title.toLowerCase()}…`}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Theme For"
          storeValue
          onChange={(value) => setSlot(value === "dark" ? "dark" : "light")}
        >
          {(Object.keys(SLOTS) as Appearance[]).map((mode) => (
            <Grid.Dropdown.Item key={mode} title={SLOTS[mode].title} value={mode} icon={SLOTS[mode].icon} />
          ))}
        </Grid.Dropdown>
      }
    >
      <Grid.EmptyView icon={Icon.Brush} title="No Matching Themes" />
      {order.map((mode) => (
        <Grid.Section key={mode} title={SLOTS[mode].section}>
          {(data?.themes ?? [])
            .filter((theme) => theme.appearance === mode)
            .map((theme) => {
              const current = data?.[slot] === theme.id;
              return (
                <Grid.Item
                  key={theme.id}
                  title={theme.name}
                  subtitle={current ? "Current" : undefined}
                  content={{ source: theme.preview }}
                  accessory={
                    current
                      ? {
                          icon: { source: Icon.CheckCircle, tintColor: Color.Green },
                          tooltip: `Rex's ${SLOTS[slot].title.toLowerCase()}`,
                        }
                      : undefined
                  }
                  actions={
                    <ActionPanel>
                      {order.map((appearance) => (
                        <Action
                          key={appearance}
                          title={`Use as ${SLOTS[appearance].title}`}
                          icon={SLOTS[appearance].icon}
                          onAction={() => use(theme, appearance)}
                        />
                      ))}
                    </ActionPanel>
                  }
                />
              );
            })}
        </Grid.Section>
      ))}
    </Grid>
  );
}
