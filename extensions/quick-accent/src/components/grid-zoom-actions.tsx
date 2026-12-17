import { Action, ActionPanel, Icon, type Keyboard } from "@raycast/api";
import type { GridZoom } from "../hooks/use-grid-zoom";

const ZoomShortcuts = {
  ActualSize: {
    macOS: { modifiers: ["cmd"], key: "0" },
    Windows: { modifiers: ["ctrl"], key: "0" },
  },
  ZoomIn: {
    macOS: { modifiers: ["cmd"], key: "=" },
    Windows: { modifiers: ["ctrl"], key: "=" },
  },
  ZoomOut: {
    macOS: { modifiers: ["cmd"], key: "-" },
    Windows: { modifiers: ["ctrl"], key: "-" },
  },
} satisfies Record<"ActualSize" | "ZoomIn" | "ZoomOut", Keyboard.Shortcut>;

export interface GridZoomActionProps {
  zoom: GridZoom;
  shortcut?: Keyboard.Shortcut;
}

export function GridActualSize({ zoom, shortcut }: GridZoomActionProps) {
  return (
    <Action
      title="Actual Size"
      icon={Icon.Number01}
      shortcut={shortcut ?? ZoomShortcuts.ActualSize}
      onAction={() => zoom.setColumns(zoom.default)}
    />
  );
}

export function GridZoomIn({ zoom, shortcut }: GridZoomActionProps) {
  const { columns, setColumns, steps } = zoom;
  const index = steps.indexOf(columns);

  return (
    <Action
      // eslint-disable-next-line @raycast/prefer-title-case
      title="Zoom In"
      icon={Icon.PlusCircle}
      shortcut={shortcut ?? ZoomShortcuts.ZoomIn}
      onAction={() => setColumns(steps[index - 1] ?? columns)}
    />
  );
}

export function GridZoomOut({ zoom, shortcut }: GridZoomActionProps) {
  const { columns, setColumns, steps } = zoom;
  const index = steps.indexOf(columns);

  return (
    <Action
      // eslint-disable-next-line @raycast/prefer-title-case
      title="Zoom Out"
      icon={Icon.MinusCircle}
      shortcut={shortcut ?? ZoomShortcuts.ZoomOut}
      onAction={() => setColumns(steps[index + 1] ?? columns)}
    />
  );
}

export function GridZoomActions({ zoom }: { zoom: GridZoom }) {
  return (
    <ActionPanel.Section title="Zoom">
      <GridActualSize zoom={zoom} />
      <GridZoomIn zoom={zoom} />
      <GridZoomOut zoom={zoom} />
    </ActionPanel.Section>
  );
}
