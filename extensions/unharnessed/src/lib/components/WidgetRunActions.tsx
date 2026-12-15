import { Action, Icon } from "@raycast/api";
import { CONTINUE_SHORTCUT, RunActions, TRANSCRIPT_SHORTCUT } from "@/lib/components/RunActions";
import type { RunView } from "@/lib/runs/types";
import { openRunContinue, openRunDetails, openRunTranscript } from "@/lib/widgets/data";

/** A run's actions in a widget: its details open in the Unharnessed Runs command, since a widget can't push a view. */
export function WidgetRunActions({ run, onChange }: { run: RunView; onChange: () => void }) {
  return (
    <RunActions
      run={run}
      onChange={onChange}
      primary={<Action title="Show Run Details" icon={Icon.Sidebar} onAction={() => openRunDetails(run.meta.id)} />}
      // The Continue form is a view: the Unharnessed Runs command shows it.
      continueAction={
        <Action
          title="Continue Run"
          icon={Icon.Play}
          shortcut={CONTINUE_SHORTCUT}
          onAction={() => openRunContinue(run.meta.id)}
        />
      }
      // The export can take longer than a widget action may run: the Unharnessed Runs command does it.
      transcriptAction={
        <Action
          title="View Transcript in Browser"
          icon={Icon.Globe}
          shortcut={TRANSCRIPT_SHORTCUT}
          onAction={() => openRunTranscript(run.meta.id)}
        />
      }
    />
  );
}
