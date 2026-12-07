import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  useNavigation,
  LocalStorage,
  confirmAlert,
  Alert,
  showToast,
  Toast,
  Image,
  Color,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { getCurrentTimeForTz } from "./helpers/getCurrentTimeForTz";
import { getOffsetForTz } from "./helpers/getOffsetForTz";
import { formatZoneName } from "./helpers/formatZoneName";
import { getTooltipForTz } from "./helpers/getTooltipForTz";
import { TimezoneBuddy } from "./interfaces/TimezoneBuddy";
import { getColorForTz } from "./helpers/getColorForTz";
import { getIconForTz } from "./helpers/getIconForTz";
import { generateGuid } from "./helpers/guid";
import { getCurrentTimeHeader } from "./helpers/getCurrentTimeHeader";
import { getOffsetHrsDisplay } from "./helpers/getOffsetHrsDisplay";
import { getAvatarForBuddy } from "./helpers/getAvatarForBuddy";
import { formatBuddyList, parseBuddyList } from "./helpers/buddyList";
import { BuddySortMode, sortBuddies } from "./helpers/sortBuddies";
import { ALL_TIMEZONES, LOCAL_TIMEZONE } from "./helpers/timezones";

const INITIAL_ROW_COUNT = 3;

/** Saves imported buddies. Rejects if they could not be saved, so the form can stay open. */
type OnImport = (buddies: TimezoneBuddy[]) => Promise<void>;

// Saves via `onImport`, then closes the form. On failure, keeps the form (and its input) open.
async function importAndClose(onImport: OnImport, buddies: TimezoneBuddy[], pop: () => void) {
  try {
    await onImport(buddies);
    pop();
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to save buddies",
      message: err instanceof Error ? err.message : undefined,
    });
  }
}

function CreateBuddyForm(props: { onCreate: (buddy: TimezoneBuddy) => void }) {
  const { pop } = useNavigation();
  const allTimezones = useMemo(() => ALL_TIMEZONES, []);
  const [nameError, setNameError] = useState<string | undefined>();
  const nameRequiredError = "The name field is required";

  function dropNameErrorIfNeeded() {
    if (nameError && nameError.length > 0) {
      setNameError(undefined);
    }
  }

  function handleSubmit(values: { name: string; twitter_handle: string; timezone: string }): void {
    if (values.name?.length == 0) {
      setNameError(nameRequiredError);
      return;
    }

    props.onCreate({
      id: generateGuid(),
      name: values.name,
      twitter_handle: values.twitter_handle || "",
      tz: values.timezone,
      avatar: getAvatarForBuddy(values.name, values.twitter_handle),
    });
    pop();
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Buddy" onSubmit={handleSubmit} icon={Icon.AddPerson} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        error={nameError}
        onChange={dropNameErrorIfNeeded}
        onBlur={(event) => {
          if (event.target.value?.length == 0) {
            setNameError(nameRequiredError);
          } else {
            dropNameErrorIfNeeded();
          }
        }}
      />
      <Form.TextField id="twitter_handle" title="Twitter/X handle (optional)" info="Used to fetch profile images" />
      <Form.Dropdown id="timezone" title="Select Timezone">
        {allTimezones &&
          allTimezones.map((tz: string) => <Form.Dropdown.Item value={tz} key={tz} title={formatZoneName(tz)} />)}
      </Form.Dropdown>
    </Form>
  );
}

function EditBuddyForm(props: {
  buddy: TimezoneBuddy;
  index: number;
  onUpdate: (buddy: TimezoneBuddy, index: number) => void;
}) {
  const { pop } = useNavigation();
  const allTimezones = useMemo(() => ALL_TIMEZONES, []);
  const [nameError, setNameError] = useState<string | undefined>();
  const nameRequiredError = "The name field is required";

  function dropNameErrorIfNeeded() {
    if (nameError && nameError.length > 0) {
      setNameError(undefined);
    }
  }

  function handleSubmit(values: { name: string; twitter_handle: string; timezone: string }): void {
    if (values.name?.length == 0) {
      setNameError(nameRequiredError);
      return;
    }

    props.onUpdate(
      {
        id: props.buddy.id,
        name: values.name,
        twitter_handle: values.twitter_handle || "",
        tz: values.timezone,
        avatar: getAvatarForBuddy(values.name, values.twitter_handle),
      },
      props.index,
    );
    pop();
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Update Buddy" onSubmit={handleSubmit} icon={Icon.Pencil} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        defaultValue={props.buddy.name}
        error={nameError}
        onChange={dropNameErrorIfNeeded}
        onBlur={(event) => {
          if (event.target.value?.length == 0) {
            setNameError(nameRequiredError);
          } else {
            dropNameErrorIfNeeded();
          }
        }}
      />
      <Form.TextField
        id="twitter_handle"
        title="Twitter/X handle (optional)"
        info="Used to fetch profile images"
        defaultValue={props.buddy.twitter_handle}
      />
      <Form.Dropdown id="timezone" title="Select Timezone" defaultValue={props.buddy.tz}>
        {allTimezones &&
          allTimezones.map((tz: string) => <Form.Dropdown.Item value={tz} key={tz} title={formatZoneName(tz)} />)}
      </Form.Dropdown>
    </Form>
  );
}

// Field ids for row `i`. Rows are added at runtime, so the ids are generated.
const rowFields = (i: number) => ({ name: `name_${i}`, tz: `tz_${i}`, handle: `handle_${i}` });

function emptyRowValues(i: number): Record<string, string> {
  const ids = rowFields(i);
  return { [ids.name]: "", [ids.tz]: LOCAL_TIMEZONE, [ids.handle]: "" };
}

function AddMultipleBuddiesForm(props: { onImport: OnImport }) {
  const { pop } = useNavigation();
  const [rowCount, setRowCount] = useState(INITIAL_ROW_COUNT);

  // useForm keeps every field controlled, so values survive when rows are added or removed.
  const firstNameId = rowFields(0).name;
  const { handleSubmit, itemProps, setValue, setValidationError, focus } = useForm<Record<string, string>>({
    initialValues: Object.assign({}, ...Array.from({ length: INITIAL_ROW_COUNT }, (_, i) => emptyRowValues(i))),
    async onSubmit(values) {
      const buddies: TimezoneBuddy[] = [];
      for (let i = 0; i < rowCount; i++) {
        const ids = rowFields(i);
        const name = (values[ids.name] ?? "").trim();
        if (!name) {
          continue; // rows left blank are ignored
        }
        const twitterHandle = (values[ids.handle] ?? "").trim().replace(/^@/, "");
        buddies.push({
          id: generateGuid(),
          name,
          twitter_handle: twitterHandle,
          tz: values[ids.tz] || LOCAL_TIMEZONE,
          avatar: getAvatarForBuddy(name, twitterHandle),
        });
      }
      if (buddies.length === 0) {
        const message = "Enter at least one name";
        setValidationError(firstNameId, message);
        focus(firstNameId);
        await showToast({ style: Toast.Style.Failure, title: message });
        return false;
      }

      await importAndClose(props.onImport, buddies, pop);
    },
  });

  // Typing a name in any row clears the "at least one name" error on the first row.
  function nameProps(i: number): FieldProps {
    const props = itemProps[rowFields(i).name];
    return {
      ...props,
      onChange: (value: string) => {
        setValidationError(firstNameId, undefined);
        props.onChange?.(value);
      },
    };
  }

  function addRow() {
    Object.entries(emptyRowValues(rowCount)).forEach(([id, value]) => setValue(id, value));
    setRowCount((count) => count + 1);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Buddies" onSubmit={handleSubmit} icon={Icon.AddPerson} />
          <Action
            title="Add Row"
            icon={Icon.Plus}
            shortcut={{ macOS: { modifiers: ["cmd"], key: "n" }, Windows: { modifiers: ["ctrl"], key: "n" } }}
            onAction={addRow}
          />
          {rowCount > 1 && (
            <Action
              title="Remove Last Row"
              icon={Icon.Minus}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "backspace" },
                Windows: { modifiers: ["ctrl"], key: "backspace" },
              }}
              onAction={() => setRowCount((count) => count - 1)}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description text="Rows left without a name are skipped. Add Row (⌘N) for more." />
      {Array.from({ length: rowCount }, (_, i) => {
        const ids = rowFields(i);
        return (
          <BuddyRowFields
            key={i}
            index={i}
            nameProps={nameProps(i)}
            tzProps={itemProps[ids.tz]}
            handleProps={itemProps[ids.handle]}
          />
        );
      })}
    </Form>
  );
}

type FieldProps = Form.ItemProps<string>;

function BuddyRowFields(props: { index: number; nameProps: FieldProps; tzProps: FieldProps; handleProps: FieldProps }) {
  const i = props.index;
  return (
    <>
      {i > 0 && <Form.Separator />}
      <Form.TextField title={`Buddy ${i + 1}`} placeholder="Name" {...props.nameProps} />
      <Form.Dropdown title="Timezone" {...props.tzProps}>
        {ALL_TIMEZONES.map((tz) => (
          <Form.Dropdown.Item value={tz} key={tz} title={formatZoneName(tz)} />
        ))}
      </Form.Dropdown>
      <Form.TextField title="Twitter/X (optional)" placeholder="handle" {...props.handleProps} />
    </>
  );
}

function AddMultipleBuddiesAction(props: { onImport: OnImport }) {
  return (
    <Action.Push
      icon={Icon.AddPerson}
      title="Add Multiple Buddies"
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "n" },
        Windows: { modifiers: ["ctrl", "shift"], key: "n" },
      }}
      target={<AddMultipleBuddiesForm onImport={props.onImport} />}
    />
  );
}

function SortBuddiesMenu(props: { onSort: (mode: BuddySortMode) => void }) {
  return (
    <ActionPanel.Submenu
      title="Sort Buddies…"
      icon={Icon.ArrowUp}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "s" },
        Windows: { modifiers: ["ctrl", "shift"], key: "s" },
      }}
    >
      <Action title="By Name" icon={Icon.Person} onAction={() => props.onSort("name")} />
      <Action title="By Local Time" icon={Icon.Clock} onAction={() => props.onSort("time")} />
      <Action title="By Timezone" icon={Icon.Globe} onAction={() => props.onSort("timezone")} />
    </ActionPanel.Submenu>
  );
}

function ImportBuddiesForm(props: { onImport: OnImport }) {
  const { pop } = useNavigation();

  const { handleSubmit, itemProps } = useForm<{ list: string }>({
    validation: {
      list: (value) => {
        const { buddies, errors } = parseBuddyList(value ?? "", ALL_TIMEZONES);
        if (errors.length > 0) {
          return errors.join("\n");
        }
        if (buddies.length === 0) {
          return "Add at least one buddy";
        }
      },
    },
    async onSubmit(values) {
      await importAndClose(props.onImport, parseBuddyList(values.list, ALL_TIMEZONES).buddies, pop);
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Buddies" onSubmit={handleSubmit} icon={Icon.Upload} />
        </ActionPanel>
      }
    >
      <Form.Description text='One buddy per line: Name, Timezone, Twitter/X handle (optional). Tab-separated rows pasted from a spreadsheet also work. Wrap a name that contains a comma in double quotes: "Smith, John", Europe/London' />
      <Form.TextArea
        title="Buddies"
        placeholder={"Ada Lovelace, Europe/London\nGrace Hopper, America/New_York, gracehopper"}
        {...itemProps.list}
      />
    </Form>
  );
}

function ImportBuddiesAction(props: { onImport: OnImport }) {
  return (
    <Action.Push
      icon={Icon.Upload}
      title="Import Buddies"
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "i" },
        Windows: { modifiers: ["ctrl", "shift"], key: "i" },
      }}
      target={<ImportBuddiesForm onImport={props.onImport} />}
    />
  );
}

function CopyBuddiesAction(props: { buddies: TimezoneBuddy[] }) {
  return (
    <Action.CopyToClipboard
      icon={Icon.Clipboard}
      title="Copy All Buddies"
      content={formatBuddyList(props.buddies)}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "c" },
        Windows: { modifiers: ["ctrl", "shift"], key: "c" },
      }}
    />
  );
}

function CreateBuddyAction(props: { onCreate: (buddy: TimezoneBuddy) => void }) {
  return (
    <Action.Push
      icon={Icon.AddPerson}
      title="Add Buddy"
      shortcut={{ macOS: { modifiers: ["cmd"], key: "n" }, Windows: { modifiers: ["ctrl"], key: "n" } }}
      target={<CreateBuddyForm onCreate={props.onCreate} />}
    />
  );
}

function EditBuddyAction(props: {
  index: number;
  buddy: TimezoneBuddy;
  onUpdate: (buddy: TimezoneBuddy, index: number) => void;
}) {
  return (
    <Action.Push
      icon={Icon.Pencil}
      title={'Edit "' + props.buddy.name + '"'}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "e" }, Windows: { modifiers: ["ctrl"], key: "e" } }}
      target={<EditBuddyForm buddy={props.buddy} index={props.index} onUpdate={props.onUpdate} />}
    />
  );
}

function DeleteBuddyAction(props: { onDelete: () => void }) {
  return (
    <Action
      icon={Icon.Trash}
      title="Delete Buddy"
      style={Action.Style.Destructive}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "x" }, Windows: { modifiers: ["ctrl"], key: "d" } }}
      onAction={props.onDelete}
    />
  );
}

export default function Command() {
  const [buddies, setBuddies] = useState<TimezoneBuddy[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentHrOffset, setCurrentHrOffset] = useState(0);
  async function updateBuddies(newBuddies: TimezoneBuddy[]) {
    await LocalStorage.setItem("buddies", JSON.stringify(newBuddies));
    setBuddies(newBuddies);
  }

  useEffect(() => {
    async function getBuddies() {
      const buddies = await LocalStorage.getItem<string>("buddies");

      if (buddies) {
        setBuddies(JSON.parse(buddies));
      }

      setLoading(false);
    }

    getBuddies();
  }, []);

  async function handleCreate(buddy: TimezoneBuddy) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Adding buddy...",
    });

    try {
      const newBuddies = [...buddies, buddy];
      updateBuddies(newBuddies);

      toast.style = Toast.Style.Success;
      toast.title = "Buddy added";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to add buddy";
      if (err instanceof Error) {
        toast.message = err.message;
      }
    }
  }

  async function handleImport(imported: TimezoneBuddy[]) {
    const existing = new Set(buddies.map((b) => `${b.name.toLowerCase()}|${b.tz}`));
    const fresh = imported.filter((b) => {
      const key = `${b.name.toLowerCase()}|${b.tz}`;
      if (existing.has(key)) {
        return false;
      }
      existing.add(key);
      return true;
    });
    const skipped = imported.length - fresh.length;

    await updateBuddies([...buddies, ...fresh]);
    await showToast({
      style: Toast.Style.Success,
      title: `Imported ${fresh.length} ${fresh.length === 1 ? "buddy" : "buddies"}`,
      message: skipped > 0 ? `Skipped ${skipped} already in your list` : undefined,
    });
  }

  async function handleSort(mode: BuddySortMode) {
    await updateBuddies(sortBuddies(buddies, mode));
    await showToast({ style: Toast.Style.Success, title: "Buddies sorted" });
  }

  async function handleUpdate(buddy: TimezoneBuddy, index: number) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Updating buddy...",
    });

    try {
      const newBuddies = [...buddies];
      newBuddies.splice(index, 1, buddy);
      updateBuddies(newBuddies);

      toast.style = Toast.Style.Success;
      toast.title = "Buddy updated";
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "Failed to update buddy";
      if (err instanceof Error) {
        toast.message = err.message;
      }
    }
  }

  async function handleDelete(index: number) {
    if (
      await confirmAlert({
        title: "Delete this buddy?",
        icon: { source: Icon.Trash, tintColor: Color.Red },
        message: "This action cannot be undone.",
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      })
    ) {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Deleting buddy...",
      });

      try {
        const newBuddies = [...buddies];
        newBuddies.splice(index, 1);
        updateBuddies(newBuddies);

        toast.style = Toast.Style.Success;
        toast.title = "Buddy deleted";
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Failed to delete buddy";
        if (err instanceof Error) {
          toast.message = err.message;
        }
      }
    }
  }

  async function moveUp(index: number) {
    if (index > 0) {
      const newBuddies = [...buddies];
      const buddy = newBuddies[index];
      newBuddies[index] = newBuddies[index - 1];
      newBuddies[index - 1] = buddy;
      await updateBuddies(newBuddies);
    }
  }

  async function moveDown(index: number) {
    if (index < buddies.length - 1) {
      const newBuddies = [...buddies];
      const buddy = buddies[index];
      newBuddies[index] = newBuddies[index + 1];
      newBuddies[index + 1] = buddy;
      await updateBuddies(newBuddies);
    }
  }

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search your buddies..."
      actions={
        <ActionPanel>
          <CreateBuddyAction onCreate={handleCreate} />
          <AddMultipleBuddiesAction onImport={handleImport} />
          <ImportBuddiesAction onImport={handleImport} />
        </ActionPanel>
      }
    >
      <List.Section title={getCurrentTimeHeader(currentHrOffset)}>
        {buddies &&
          buddies.map((buddy, index) => (
            <List.Item
              key={buddy.id}
              title={buddy.name}
              subtitle={getOffsetForTz(buddy.tz)}
              icon={{ source: buddy.avatar, mask: Image.Mask.Circle }}
              accessories={[
                {
                  text: formatZoneName(buddy.tz),
                },
                {
                  tag: {
                    value: getCurrentTimeForTz(buddy.tz, currentHrOffset),
                    color: getColorForTz(buddy.tz, currentHrOffset),
                  },
                  tooltip: getTooltipForTz(buddy.tz, currentHrOffset),
                  icon: getIconForTz(buddy.tz, currentHrOffset),
                },

                // Show the current hour offset if it's not 0
                ...(currentHrOffset
                  ? [
                      {
                        text: `(${getOffsetHrsDisplay(currentHrOffset)})`,
                      },
                    ]
                  : []),
              ]}
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <CreateBuddyAction onCreate={handleCreate} />
                    <EditBuddyAction index={index} buddy={buddy} onUpdate={handleUpdate} />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <AddMultipleBuddiesAction onImport={handleImport} />
                    <ImportBuddiesAction onImport={handleImport} />
                    <CopyBuddiesAction buddies={buddies} />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action
                      icon={Icon.Plus}
                      title="Add 1 Hour"
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "arrowRight" },
                        Windows: { modifiers: ["ctrl"], key: "arrowRight" },
                      }}
                      onAction={() => setCurrentHrOffset((o) => o + 1)}
                    />
                    <Action
                      icon={Icon.Minus}
                      title="Subtract 1 Hour"
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "arrowLeft" },
                        Windows: { modifiers: ["ctrl"], key: "arrowLeft" },
                      }}
                      onAction={() => setCurrentHrOffset((o) => o - 1)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <SortBuddiesMenu onSort={handleSort} />
                    <Action
                      title="Move up"
                      icon={Icon.ArrowUp}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "arrowUp" },
                        Windows: { modifiers: ["shift"], key: "arrowUp" },
                      }}
                      onAction={() => moveUp(index)}
                    />
                    <Action
                      title="Move Down"
                      icon={Icon.ArrowDown}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "arrowDown" },
                        Windows: { modifiers: ["shift"], key: "arrowDown" },
                      }}
                      onAction={() => moveDown(index)}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <DeleteBuddyAction onDelete={() => handleDelete(index)} />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          ))}
      </List.Section>
    </List>
  );
}
