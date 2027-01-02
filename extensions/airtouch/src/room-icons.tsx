import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { errorMessage } from "./lib/actions";
import {
  defaultRoomIcons,
  getRoomIconOverrides,
  setRoomIconOverrides,
} from "./lib/room-icons";
import { useAirTouchState } from "./lib/state";

export default function CustomizeRoomIconsCommand() {
  const { data, isLoading, error } = useAirTouchState();
  const { data: overrides, isLoading: loadingOverrides } =
    usePromise(getRoomIconOverrides);
  const { pop } = useNavigation();
  const [icons, setIcons] = useState<Record<string, string>>({});
  const zones = data?.zones ?? [];
  const defaults = defaultRoomIcons(zones);

  useEffect(() => {
    if (overrides) setIcons(overrides);
  }, [overrides]);

  const submit = async () => {
    await setRoomIconOverrides(icons);
    await showToast({
      style: Toast.Style.Success,
      title: "Room icons saved",
      message: "The AirTouch Rooms widget will use them on its next refresh.",
    });
    pop();
  };

  const reset = async () => {
    await setRoomIconOverrides({});
    setIcons({});
    await showToast({
      style: Toast.Style.Success,
      title: "Room icons reset to defaults",
    });
  };

  return (
    <Form
      isLoading={isLoading || loadingOverrides}
      navigationTitle="Customize Room Icons"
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
              setIcons((current) => ({ ...current, [String(zone.id)]: value }))
            }
          />
        );
      })}
    </Form>
  );
}
