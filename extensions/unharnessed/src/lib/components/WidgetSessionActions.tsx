import { Action, Icon } from "@raycast/api";
import { ElsewhereActions } from "@/lib/components/ElsewhereActions";
import type { SessionInfo } from "@/lib/sessions";
import { openSessionInRuns } from "@/lib/widgets/data";

/** A session running outside Raycast, in a widget: Enter selects it in the Unharnessed Runs list. */
export function WidgetSessionActions({ session, onRefresh }: { session: SessionInfo; onRefresh: () => void }) {
  return (
    <ElsewhereActions
      session={session}
      onRefresh={onRefresh}
      primary={
        <Action title="Show in Unharnessed Runs" icon={Icon.List} onAction={() => openSessionInRuns(session.id)} />
      }
    />
  );
}
