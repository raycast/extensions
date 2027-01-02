import { Color, Icon } from "@raycast/api";
import type { Image } from "@raycast/api";
import type { ComponentStatusValue, StatusIndicator } from "@/types";

export function indicatorColor(indicator: StatusIndicator | string): Color {
  switch (indicator) {
    case "none":
      return Color.Green;
    case "minor":
      return Color.Yellow;
    case "major":
      return Color.Orange;
    case "critical":
      return Color.Red;
    default:
      return Color.SecondaryText;
  }
}

export function indicatorListIcon(
  indicator: StatusIndicator | string,
): Image.ImageLike {
  switch (indicator) {
    case "none":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "minor":
      return { source: Icon.Warning, tintColor: Color.Yellow };
    case "major":
      return { source: Icon.Warning, tintColor: Color.Orange };
    case "critical":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    default:
      return { source: Icon.QuestionMark, tintColor: Color.SecondaryText };
  }
}

export function componentStatusLabel(
  status: ComponentStatusValue | string,
): string {
  switch (status) {
    case "operational":
      return "Operational";
    case "degraded_performance":
      return "Degraded Performance";
    case "partial_outage":
      return "Partial Outage";
    case "major_outage":
      return "Major Outage";
    case "full_outage":
      return "Major Outage";
    case "under_maintenance":
      return "Under Maintenance";
    default:
      return status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

export function componentStatusColor(
  status: ComponentStatusValue | string,
): Color {
  switch (status) {
    case "operational":
      return Color.Green;
    case "degraded_performance":
      return Color.Yellow;
    case "partial_outage":
      return Color.Orange;
    case "major_outage":
    case "full_outage":
      return Color.Red;
    case "under_maintenance":
      return Color.Blue;
    default:
      return Color.SecondaryText;
  }
}

function componentStatusIcon(status: ComponentStatusValue | string): Icon {
  switch (status) {
    case "operational":
      return Icon.CheckCircle;
    case "degraded_performance":
    case "partial_outage":
    case "under_maintenance":
      return Icon.Warning;
    case "major_outage":
    case "full_outage":
      return Icon.XMarkCircle;
    default:
      return Icon.QuestionMark;
  }
}

export function componentStatusListIcon(
  status: ComponentStatusValue | string,
): Image.ImageLike {
  return {
    source: componentStatusIcon(status),
    tintColor: componentStatusColor(status),
  };
}
