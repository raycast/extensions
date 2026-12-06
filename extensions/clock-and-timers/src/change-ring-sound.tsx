import { Action, ActionPanel, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { playSound } from "./alert";
import { getSelectedRingSound, listRingSounds, setSelectedRingSound, type RingSound } from "./sounds";

export default function Command() {
  const sounds = listRingSounds();
  const {
    data: selectedId,
    isLoading,
    mutate,
  } = usePromise(async () => (await getSelectedRingSound())?.id, [], {
    failureToastOptions: { title: "Could not load the ring sound" },
  });

  async function preview(sound: RingSound) {
    try {
      await playSound(sound);
    } catch (error) {
      await showFailureToast(error, { title: "Could not play sound" });
    }
  }

  async function select(sound: RingSound) {
    try {
      await mutate(setSelectedRingSound(sound.id), { optimisticUpdate: () => sound.id });
    } catch (error) {
      await showFailureToast(error, { title: "Could not save the ring sound" });
      return;
    }
    await showToast({ style: Toast.Style.Success, title: `Ring sound set to ${sound.title}` });
    await preview(sound);
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search ring sounds">
      <List.EmptyView
        title="No system sounds found"
        description="Timer finish will stay silent until a sound is available."
      />
      {sounds.map((sound) => {
        const isCurrent = sound.id === selectedId;
        return (
          <List.Item
            key={sound.id}
            icon={isCurrent ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.SpeakerOn}
            title={sound.title}
            subtitle={isCurrent ? "Current" : undefined}
            accessories={isCurrent ? [{ text: "Selected" }] : []}
            actions={
              <ActionPanel>
                <Action title="Use Ring Sound" icon={Icon.Check} onAction={() => select(sound)} />
                <Action title="Preview" icon={Icon.Play} onAction={() => preview(sound)} />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
