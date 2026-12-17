import { Action, ActionPanel, Color, Grid, Icon, showToast, Toast } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { useState } from "react";
import { appAction } from "./lib/rex";
import { showError } from "./lib/setup";
import { Appearance, currentMode, loadThemes, Theme } from "./lib/themes";

const SLOTS: Record<Appearance, { title: string; section: string; icon: Icon }> = {
  light: { title: "Light Theme", section: "Light Themes", icon: Icon.Sun },
  dark: { title: "Dark Theme", section: "Dark Themes", icon: Icon.Moon },
};

/** Rex's themes as previews, to choose the one Rex uses in light or dark appearance */
export default function Command() {
  const [chosen, setChosen] = useState<Appearance>();
  const { data, error, isLoading, mutate, revalidate } = useCachedPromise(loadThemes, [], {
    keepPreviousData: true,
    onError: (error) => showError(error, "Couldn't Load Rex's Themes", retry),
  });
  function retry(): void {
    revalidate();
  }
  // Starts on the appearance Rex shows now, read fresh each time, so a choice changes what is on
  // screen. No theme is offered until it is known, so Enter can't change slots under the user.
  const { data: mode } = usePromise(currentMode);
  const slot = chosen ?? mode;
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
      await showError(error, `Couldn't Switch to ${theme.name}`);
    }
  };

  return (
    <Grid
      columns={4}
      aspectRatio="3/2"
      fit={Grid.Fit.Fill}
      isLoading={isLoading || !slot}
      searchBarPlaceholder={slot ? `Search themes for the ${SLOTS[slot].title.toLowerCase()}…` : "Search themes…"}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Theme For"
          value={slot}
          onChange={(value) => slot && value !== slot && setChosen(value === "dark" ? "dark" : "light")}
        >
          {(Object.keys(SLOTS) as Appearance[]).map((mode) => (
            <Grid.Dropdown.Item key={mode} title={SLOTS[mode].title} value={mode} icon={SLOTS[mode].icon} />
          ))}
        </Grid.Dropdown>
      }
    >
      {error && !data ? (
        <Grid.EmptyView
          icon={Icon.Warning}
          title="Couldn't Load Rex's Themes"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
            </ActionPanel>
          }
        />
      ) : (
        <Grid.EmptyView icon={Icon.Brush} title="No Matching Themes" />
      )}
      {slot &&
        order.map((mode) => (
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
