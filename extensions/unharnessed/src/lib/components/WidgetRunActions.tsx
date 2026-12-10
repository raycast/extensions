import { Action, Icon } from "@raycast/api";
import { RunActions } from "@/lib/components/RunActions";
import type { RunView } from "@/lib/runs/types";
import { openRunDetails } from "@/lib/widgets/data";

/** A run's actions in a widget: its details open in the Unharnessed Runs command, since a widget can't push a view. */
export function WidgetRunActions({ run, onChange }: { run: RunView; onChange: () => void }) {
  return (
    <RunActions
      run={run}
      onChange={onChange}
      primary={<Action title="Show Run Details" icon={Icon.Sidebar} onAction={() => openRunDetails(run.meta.id)} />}
    />
  );
}
