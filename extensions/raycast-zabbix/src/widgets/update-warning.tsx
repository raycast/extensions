import * as React from "react";
import type { LoadProblemsError } from "@ui/ProblemsView/function";
import { Color, Icon, Widget } from "@raycast/api";

/* Warning item shown when some Zabbix Servers failed to load,
   alongside retained results (partial or cached data) */
export function UpdateWarningItem({
  errors,
}: {
  errors: LoadProblemsError[];
}): React.JSX.Element {
  /* Failed Server Names */
  const names = React.useMemo(() => {
    return errors.map((v) => v.name).join(", ");
  }, [errors]);

  /* Full Detail shown on hovering the icon */
  const tooltip = React.useMemo(() => {
    return errors.map((v) => `${v.name}: ${v.reason}`).join("\n");
  }, [errors]);

  return (
    <Widget.List.Item
      key="update-warning"
      title={`${errors.length} server${errors.length > 1 ? "s" : ""} failed`}
      subtitle={names}
      icon={{
        value: { source: Icon.Warning, tintColor: Color.Orange },
        tooltip,
      }}
    />
  );
}
