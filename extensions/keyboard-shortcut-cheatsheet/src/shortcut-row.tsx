import { Color, Icon, List } from "@raycast/api";
import { keycapLabels } from "./schema";
import type { NewShortcut } from "./types";

export function ShortcutRow({
  shortcut,
  ...props
}: { shortcut: NewShortcut } & Pick<List.Item.Props, "actions" | "icon">) {
  const { title, keys, category, tags = [] } = shortcut;
  return (
    <List.Item
      {...props}
      icon={props.icon ?? { source: Icon.Dot, tintColor: Color.SecondaryText }}
      title={title}
      subtitle={tags.join(" · ") || undefined}
      keywords={[keys, title, category ?? "", ...tags]}
      accessories={[
        ...(shortcut.pinned ? [{ icon: Icon.Pin, tooltip: "Pinned" }] : []),
        { tag: { value: keycapLabels(keys).join(" "), color: "#52CDBE" } },
      ]}
    />
  );
}
