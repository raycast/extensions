import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { FavoriteGroup } from "../favorites";
import { Coordinates, parseCoordinate } from "../geo";

const GROUP_ICONS: Array<[emoji: string, title: string]> = [
  ["⭐", "Star"],
  ["🏠", "Home"],
  ["🏢", "Building"],
  ["💼", "Work"],
  ["📍", "Pin"],
  ["❤️", "Heart"],
  ["⚡️", "Bolt"],
  ["🚲", "Bike"],
  ["🗺️", "Map"],
  ["🏥", "Hospital"],
  ["📚", "Library"],
  ["🏖️", "Beach"],
  ["🚗", "Car"],
  ["🚕", "Taxi"],
  ["🚆", "Train"],
  ["🚌", "Bus"],
  ["✈️", "Airport"],
  ["🏫", "School"],
  ["🏋️", "Gym"],
  ["🛒", "Groceries"],
  ["☕️", "Coffee"],
  ["🍽️", "Restaurant"],
  ["🎬", "Cinema"],
  ["🌳", "Park"],
  ["🏟️", "Stadium"],
  ["🧳", "Travel"],
  ["💃🏻", "Dance"],
];

export type GroupValues = { name: string; icon: string };

/** Creates a group, or edits `group` when it is given. */
export function GroupForm({
  group,
  onSubmit,
}: {
  group?: FavoriteGroup;
  onSubmit: (values: GroupValues) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<GroupValues>({
    initialValues: { name: group?.name ?? "", icon: group?.icon ?? "⭐" },
    validation: { name: FormValidation.Required },
    async onSubmit(values) {
      try {
        await onSubmit(values);
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Could not save the group" });
      }
    },
  });

  return (
    <Form
      navigationTitle={group ? "Edit Group" : "New Group"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={group ? "Save Group" : "Create Group"}
            icon={group ? Icon.Pencil : Icon.Plus}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Home" {...itemProps.name} />
      <Form.Dropdown title="Icon" {...itemProps.icon}>
        {GROUP_ICONS.map(([emoji, title]) => (
          <Form.Dropdown.Item key={emoji} value={emoji} title={title} icon={emoji} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}

export function RenameStationForm({
  stationName,
  customName,
  onSubmit,
}: {
  stationName: string;
  customName?: string;
  onSubmit: (name: string) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ customName: string }>({
    initialValues: { customName: customName ?? "" },
    validation: { customName: (value) => (value?.trim() ? undefined : "Enter a name") },
    async onSubmit(values) {
      await onSubmit(values.customName.trim());
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Rename Station"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename Station" icon={Icon.Pencil} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Station" text={stationName} />
      <Form.TextField
        title="Custom Name"
        placeholder="Home"
        info="The list shows the original name next to the custom name."
        {...itemProps.customName}
      />
    </Form>
  );
}

export function LocationForm({
  location,
  onSubmit,
}: {
  location?: Coordinates;
  onSubmit: (location: Coordinates) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ latitude: string; longitude: string }>({
    initialValues: {
      latitude: location ? String(location.latitude) : "",
      longitude: location ? String(location.longitude) : "",
    },
    validation: {
      latitude: (value) => (parseCoordinate(value, 90) === undefined ? "Enter a number between -90 and 90" : undefined),
      longitude: (value) =>
        parseCoordinate(value, 180) === undefined ? "Enter a number between -180 and 180" : undefined,
    },
    async onSubmit(values) {
      const latitude = parseCoordinate(values.latitude, 90);
      const longitude = parseCoordinate(values.longitude, 180);
      if (latitude === undefined || longitude === undefined) return;
      await onSubmit({ latitude, longitude });
      pop();
    },
  });

  return (
    <Form
      navigationTitle="Set Location"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Set Location" icon={Icon.Pin} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="The extension uses these coordinates only to sort the stations by distance." />
      <Form.TextField title="Latitude" placeholder="41.3851" {...itemProps.latitude} />
      <Form.TextField title="Longitude" placeholder="2.1734" {...itemProps.longitude} />
    </Form>
  );
}
