import { Widget } from "@raycast/api";
import { useLimitsWidget } from "../components/WidgetParts";
import { limitStatus, widgetLimits } from "../utils/widget-data";

export default function LimitStatus() {
  const { agents, isLoading, empty, actions } = useLimitsWidget();
  const limits = widgetLimits(agents);
  return (
    <Widget.Status isLoading={isLoading} actions={actions} {...(limits.length > 0 ? limitStatus(limits) : empty)} />
  );
}
