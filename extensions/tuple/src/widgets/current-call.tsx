import { Action, ActionPanel, Color, Icon, showToast, Toast, Widget } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { copyAiContext, toValidDate } from "../lib/calls";
import {
  getActiveCall,
  hangUpCall,
  isNoActiveCall,
  muteCall,
  startCapture,
  stopCapture,
  stopWebcam,
  unmuteCall,
} from "../lib/tuple";
import { ActiveCall, callPeople, memberSummary } from "../lib/types";
import { errorCard, firstLoad, launch, useRefreshWhileVisible } from "../lib/widget";

async function loadActiveCall(): Promise<ActiveCall | null> {
  try {
    return await getActiveCall();
  } catch (error) {
    if (isNoActiveCall(error)) return null;
    throw error;
  }
}

export default function CurrentCall() {
  const call = usePromise(loadActiveCall, [], { onError: () => {} });
  useRefreshWhileVisible(call.revalidate, 5_000);
  const isLoading = firstLoad(call);

  if (call.error) {
    const { emptyState, actions } = errorCard(call.error, call.revalidate);
    return (
      <Widget.Timer isLoading={isLoading} title="Current Call" actions={actions}>
        {emptyState}
      </Widget.Timer>
    );
  }

  const active = call.data;
  if (!active) {
    return (
      <Widget.Timer
        isLoading={isLoading}
        title="Current Call"
        actions={
          <ActionPanel>
            <Action title="Join Personal Room" icon={Icon.House} onAction={() => launch("join-personal-room")} />
            <Action title="Search Contacts" icon={Icon.TwoPeople} onAction={() => launch("search-contacts")} />
          </ActionPanel>
        }
      >
        <Widget.EmptyState title="Not on a Call" subtitle="Join your room or call a contact" />
      </Widget.Timer>
    );
  }

  const title = memberSummary(callPeople(active.participants)) ?? "Tuple Call";
  const subtitle = [active.muted && "Muted", active.transcribing && "Capturing"].filter(Boolean).join(" · ") || "Live";
  const run = (action: () => Promise<void>) => runAndRefresh(action, call.revalidate);

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={title}
      subtitle={subtitle}
      startedAt={toValidDate(active.started_at)}
      color={active.muted ? Color.Red : Color.Green}
      actions={
        <ActionPanel>
          <Action
            title={active.muted ? "Unmute" : "Mute"}
            icon={active.muted ? Icon.Microphone : Icon.MicrophoneDisabled}
            onAction={() => run(active.muted ? unmuteCall : muteCall)}
          />
          <Action
            title={active.transcribing ? "Stop Capture" : "Start Capture"}
            icon={active.transcribing ? Icon.Stop : Icon.SpeechBubble}
            onAction={() => run(active.transcribing ? stopCapture : startCapture)}
          />
          <Action
            title="Stop Webcam"
            icon={Icon.VideoDisabled}
            onAction={() =>
              run(async () => {
                await stopWebcam(active.call_id);
                await showToast({ style: Toast.Style.Success, title: "Asked Tuple to stop your webcam" });
              })
            }
          />
          <Action title="Copy AI Context" icon={Icon.Clipboard} onAction={() => copyAiContext(active.call_id)} />
          <Action
            title="Leave Call"
            icon={Icon.PhoneRinging}
            style={Action.Style.Destructive}
            onAction={() => run(hangUpCall)}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={title} subtitle="Calling…" />
    </Widget.Timer>
  );
}

async function runAndRefresh(action: () => Promise<void>, refresh: () => void) {
  try {
    await action();
    refresh();
  } catch (error) {
    await showFailureToast(error, { title: "Tuple Action Failed" });
  }
}
