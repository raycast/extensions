import type { ComponentStatusValue, StatusIndicator } from "@/types";

const INDICATOR_SEVERITY: Record<StatusIndicator, number> = {
  none: 0,
  minor: 1,
  major: 2,
  critical: 3,
};

export function worstIndicator(indicators: StatusIndicator[]): StatusIndicator {
  return indicators.reduce<StatusIndicator>(
    (worst, indicator) =>
      INDICATOR_SEVERITY[indicator] > INDICATOR_SEVERITY[worst]
        ? indicator
        : worst,
    "none",
  );
}

export const COMPONENT_STATUS_SEVERITY = {
  operational: 0,
  under_maintenance: 1,
  degraded_performance: 2,
  partial_outage: 3,
  major_outage: 4,
} satisfies Record<ComponentStatusValue, number>;

export function worstComponentStatus(
  statuses: ComponentStatusValue[],
): ComponentStatusValue {
  return statuses.reduce<ComponentStatusValue>(
    (worst, status) =>
      COMPONENT_STATUS_SEVERITY[status] > COMPONENT_STATUS_SEVERITY[worst]
        ? status
        : worst,
    "operational",
  );
}

export function componentStatusToIndicator(
  status: ComponentStatusValue,
): StatusIndicator {
  switch (status) {
    case "operational":
      return "none";
    case "under_maintenance":
    case "degraded_performance":
      return "minor";
    case "partial_outage":
      return "major";
    case "major_outage":
      return "critical";
  }
}
