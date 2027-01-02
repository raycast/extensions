import {
  Action,
  ActionPanel,
  Alert,
  Form,
  Icon,
  confirmAlert,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { useState } from "react";
import { errorMessage } from "./lib/actions";
import {
  cleanRoomIconOverrides,
  defaultRoomIcons,
  roomIconsStorageKey,
  type RoomIconOverrides,
} from "./lib/room-icons";
import { useAirTouchState } from "./lib/state";

export default function CustomizeRoomIconsCommand() {
  const { data, isLoading, error } = useAirTouchState();
  const {
    value: storedIcons,
    setValue: setStoredIcons,
    removeValue: removeStoredIcons,
    isLoading: loadingIcons,
  } = useLocalStorage<RoomIconOverrides>(roomIconsStorageKey(), {});
  const [draft, setDraft] = useState<RoomIconOverrides | undefined>();
  const { pop } = useNavigation();
  const icons = draft ?? storedIcons ?? {};
  const zones = data?.zones ?? [];
  const defaults = defaultRoomIcons(zones);

  const submit = async () => {
    await setStoredIcons(cleanRoomIconOverrides(icons));
    await showToast({
      style: Toast.Style.Success,
      title: "Room icons saved",
      message: "The AirTouch Rooms widget will use them on its next refresh.",
    });
    pop();
  };

  const reset = async () => {
    const confirmed = await confirmAlert({
      title: "Reset room icons?",
      message: "This removes all custom room icons and restores the defaults.",
      primaryAction: {
        title: "Reset to Defaults",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;
    await removeStoredIcons();
    setDraft({});
    await showToast({
      style: Toast.Style.Success,
      title: "Room icons reset to defaults",
    });
  };

  return (
    <Form
      isLoading={isLoading || loadingIcons}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Room Icons"
            icon={Icon.Check}
            onSubmit={submit}
          />
          <Action
            title="Reset All to Defaults"
            icon={Icon.ArrowCounterClockwise}
            style={Action.Style.Destructive}
            onAction={reset}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Room icons"
        text={
          error
            ? `Couldn't load rooms: ${errorMessage(error)}`
            : "Choose an emoji for each room shown on the AirTouch Rooms widget. Leave a field blank to use its default icon."
        }
      />
      {zones.map((zone) => {
        const defaultIcon = defaults.get(zone.id) ?? "🏠";
        return (
          <Form.TextField
            key={zone.id}
            id={String(zone.id)}
            title={zone.name}
            value={icons[String(zone.id)] ?? ""}
            placeholder={`Default: ${defaultIcon}`}
            info={`Default icon: ${defaultIcon}`}
            onChange={(value) =>
              setDraft((current) => ({
                ...(current ?? storedIcons ?? {}),
                [String(zone.id)]: value,
              }))
            }
          />
        );
      })}
    </Form>
  );
}
