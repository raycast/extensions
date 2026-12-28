import { Action, ActionPanel, Color, Grid, Icon, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { type IconSet, isSingleColor, previewImage, setPageURL } from "../lib/icons";
import { loadPreview, previewPath } from "../lib/set-preview";
import { SetIcons } from "./set-icons";

const emptyPreview = `data:image/svg+xml,${encodeURIComponent(previewImage([]))}`;

/** A set as on the website: a few of its icons, its name and its size. */
export function SetGridItem({ set }: { set: IconSet }) {
  // Without a preview the card still has its name, so a failure needs no toast.
  const { data: loaded } = usePromise(loadPreview, [set], { onError: () => {} });
  const path = previewPath(set);
  return (
    <Grid.Item
      content={{
        source: loaded ?? (existsSync(path) ? path : emptyPreview),
        tintColor: isSingleColor(set.slug, set.style) ? Color.PrimaryText : undefined,
      }}
      title={set.name}
      subtitle={`${set.count.toLocaleString("en-US")} icons`}
      actions={
        <ActionPanel>
          <Action.Push title="Show Icons" icon={Icon.AppWindowGrid3x3} target={<SetIcons set={set} />} />
          <Action.OpenInBrowser
            title="Open on Iconbolt"
            url={setPageURL(set.slug)}
            shortcut={Keyboard.Shortcut.Common.Open}
          />
        </ActionPanel>
      }
    />
  );
}
