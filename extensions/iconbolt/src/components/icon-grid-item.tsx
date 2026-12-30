import { Color, Grid, type Image } from "@raycast/api";
import { type IconRef, type IconSet, iconTitle, isSingleColor, svgURL } from "../lib/icons";
import { IconActionPanel } from "./icon-action-panel";

/** An icon's image. A black one takes the text colour, to show on dark windows too. */
const iconImage = (icon: IconRef, style: string | undefined): Image => ({
  source: svgURL(icon),
  tintColor: isSingleColor(icon.set, style) ? Color.PrimaryText : undefined,
});

interface IconGridItemProps {
  icon: IconRef;
  /** The icon's set, once the sets have loaded. */
  set: IconSet | undefined;
  /** Whether the grid shows this set only, so that naming it would be noise. */
  insideSet?: boolean;
}

export function IconGridItem({ icon, set, insideSet }: IconGridItemProps) {
  return (
    <Grid.Item
      content={{ value: iconImage(icon, set?.style), tooltip: icon.name }}
      title={iconTitle(icon)}
      subtitle={insideSet ? undefined : set?.name}
      actions={<IconActionPanel icon={icon} set={set} insideSet={insideSet} />}
    />
  );
}
