import { showFailureToast } from "@raycast/utils";
import { hasHost, ReceiverSetup } from "./lib/setup";
import { finishVolumeCommand } from "./lib/command-feedback";
import { finishCommand, volumeMessage } from "./lib/feedback";
import { List, LaunchProps } from "@raycast/api";
import { sendControl, sendVolumeSteps } from "./lib/control";
import { parseSetVolumeInput } from "./lib/format";
import { getControlPreferences } from "./lib/preferences";

import { useEffect, useRef, useState } from "react";
import { VolumePicker, volumeState } from "./components/volume-picker";
import { useReceiver } from "./lib/use-receiver";

export default function Command(
  props: LaunchProps<{ arguments: Arguments.SetVolume }>,
) {
  if (!hasHost()) return <ReceiverSetup />;
  const level = props.arguments?.level?.trim();
  return level ? <InlineVolume level={level} /> : <CurrentVolume />;
}

function CurrentVolume() {
  const receiver = volumeState(useReceiver({ callerConfirmsWrite: true }));
  return <VolumePicker receiver={receiver} onSuccess={closeVolume} />;
}

function closeVolume(level: number | null) {
  return finishCommand(volumeMessage(level));
}

function InlineVolume({ level }: { level: string }) {
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void setVolume(level).catch((error) => {
      setFailed(true);
      return showFailureToast(error, { title: "Could not set volume" });
    });
  }, [level]);
  return failed ? (
    <CurrentVolume />
  ) : (
    <List isLoading searchBarPlaceholder="Setting volume…" />
  );
}

async function setVolume(input: string) {
  const preferences = await getControlPreferences();
  const action = parseSetVolumeInput(input, preferences.maxSetVolume);
  if (typeof action === "number") {
    await sendVolumeSteps(preferences, action);
  } else {
    await sendControl(preferences, action);
  }
  await finishVolumeCommand(preferences);
}
