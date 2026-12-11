// What both widgets draw: pinned and recent notes in Root Search, as a list or cards. A widget only
// reads; what it shows comes from `lib/widget.ts`, and notes change in the commands it opens.
import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import type { ReactNode } from "react";
import { useStore } from "../hooks/useStore";
import type { NoteLaunchContext } from "../lib/links";
import { widgetCard } from "../lib/widget";
import type { CardAction, Layout, WidgetItem } from "../lib/widget";
import { getIcon, getTintColor } from "../utils/utils";

const cardActions: Record<CardAction, ReactNode> = {
  view: (
    <Action
      key="view"
      title="View All Notes"
      icon={{ source: Icon.BulletPoints, tintColor: getTintColor("indigo") }}
      onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
    />
  ),
  create: (
    <Action
      key="create"
      title="Create Note"
      icon={{ source: Icon.PlusSquare, tintColor: getTintColor("green") }}
      onAction={() => launchCommand({ name: "create", type: LaunchType.UserInitiated })}
    />
  ),
};

// Icons only: a word at the end of a list line would cut the note's title short
const markers: Record<NonNullable<WidgetItem["marker"]>, Widget.Accessory> = {
  pinned: { icon: { source: Icon.Pin, tintColor: getTintColor("amber") }, tooltip: "Pinned" },
  draft: { icon: { source: Icon.Pencil, tintColor: Color.SecondaryText }, tooltip: "Draft" },
};

/** `show` is the widget's own "Notes to Show" setting, read by the widget with its generated type. */
export default function NotesWidget({ layout, show }: { layout: Layout; show: string }) {
  const store = useStore();
  const card = widgetCard(store, { layout, show });

  return (
    <Widget.List
      // The notes are read from disk as the widget starts, so there is nothing to wait for
      isLoading={false}
      layout={layout === "cards" ? Widget.List.Layout.Tiles : Widget.List.Layout.Rows}
      actions={<ActionPanel>{card.actions.map((action) => cardActions[action])}</ActionPanel>}
    >
      <Widget.EmptyState title={card.empty.title} subtitle={card.empty.subtitle} />
      {card.items.map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={item.title}
          subtitle={item.subtitle}
          icon={{
            value: { source: getIcon(item.icon) ?? Icon.Document, tintColor: getTintColor(item.color) },
            tooltip: item.tooltip,
          }}
          accessories={item.marker ? [markers[item.marker]] : undefined}
          actions={
            <ActionPanel>
              <Action
                title="Open Note"
                icon={{ source: Icon.Eye, tintColor: getTintColor("turquoise") }}
                onAction={() =>
                  launchCommand({
                    name: "index",
                    type: LaunchType.UserInitiated,
                    context: { noteId: item.id } satisfies NoteLaunchContext,
                  })
                }
              />
              <Action.CopyToClipboard
                title="Copy Note"
                icon={{ source: Icon.CopyClipboard, tintColor: getTintColor("turquoise") }}
                content={item.body}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
