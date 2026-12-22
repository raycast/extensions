import { Action, Alert, Icon, Keyboard, confirmAlert } from "@raycast/api";
import type { EndMode, LivePhase } from "../lib/download-session.js";

/**
 * A recording's stop actions, the same in its view and in Download History. Stop and Save keeps what was recorded and
 * is no destructive action; Discard Recording loses it, so it asks first. A wait has nothing to lose: Cancel Waiting
 * asks nothing. A recording being saved has nothing left to stop, only to discard.
 */
export function RecordingStopActions({ phase, onStop }: { phase: LivePhase; onStop: (mode: EndMode) => void }) {
  if (phase === "waiting") {
    return (
      <Action
        title="Cancel Waiting"
        icon={Icon.XMarkCircle}
        shortcut={Keyboard.Shortcut.Common.Remove}
        onAction={() => onStop("cancel")}
      />
    );
  }
  const discard = (
    <Action
      title="Discard Recording"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      shortcut={Keyboard.Shortcut.Common.Remove}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Discard this recording?",
          message: "Unsaved video or audio will be deleted. Numbered parts already saved will stay in their folder.",
          icon: Icon.Trash,
          primaryAction: { title: "Discard Recording", style: Alert.ActionStyle.Destructive },
        });
        if (confirmed) onStop("cancel");
      }}
    />
  );
  if (phase === "finishing") return discard;
  return (
    <>
      <Action title="Stop and Save" icon={Icon.SaveDocument} onAction={() => onStop("finish")} />
      {discard}
    </>
  );
}
