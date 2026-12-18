import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  getPreferenceValues,
  Icon,
  Keyboard,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useRef, useState } from "react";
import { commands, withCommand } from "./lib/commands";
import { Session } from "./lib/model";
import { reveal } from "./lib/open";
import { call, rex } from "./lib/rex";

type Props = {
  session?: Session;
  host?: string;
  hosts: string[];
  atRoot?: boolean;
  loadingHosts?: boolean;
  /** The new session's name to start with */
  name?: string;
};
type Values = {
  name: string;
  host: string;
  newFolder: boolean;
  folder: string;
  directory: string[];
  /** Which of the New Tab Commands fills the field below, by its place in them, or NONE or CUSTOM */
  command: string;
  /** The command the session runs, as chosen above or as edited for this session */
  custom: string;
};

const NONE = "none";
const CUSTOM = "custom";
// A command's own text could be "none" or "custom", so the dropdown has its place in the list
const PRESET = "preset:";

// Rex refuses a longer label, and names a session itself when given none
const MAX = 128;

/** Whether the host has a session with this name. Rex allows it, but then the name tells them apart no more. */
async function isTaken(host: string, label: string) {
  const { sessions } = JSON.parse(await rex(host, ["session", "ls", "--json"])) as { sessions?: { label?: string }[] };
  return (Array.isArray(sessions) ? sessions : []).some((session) => session.label === label);
}

function isDirectory(path: string) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** Renames the session, or without one creates a session on the chosen host and opens it */
export function SessionForm({ session, host = "", hosts, atRoot, loadingHosts, name = "" }: Props) {
  const { pop } = useNavigation();
  const preferences = getPreferenceValues<Preferences>();
  // Where new sessions start, and where their new folders go
  const root = preferences.defaultDirectory?.trim() || homedir();
  const presets = commands();
  const busy = useRef(false);
  const [isLoading, setLoading] = useState(false);
  const { handleSubmit, itemProps, values, setValidationError, setValue, reset } = useForm<Values>({
    initialValues: {
      name: session?.label ?? name,
      host,
      newFolder: Boolean(preferences.createFolderByDefault),
      folder: "",
      directory: [root],
      command: presets.length > 0 ? `${PRESET}0` : NONE,
      custom: presets[0] ?? "",
    },
    validation: {
      name: (name) => {
        const label = name?.trim() ?? "";
        if (!label && session) return "A session needs a name";
        if ([...label].length > MAX) return `At most ${MAX} characters`;
      },
    },
    async onSubmit(values) {
      if (busy.current) return;
      busy.current = true;
      const label = values.name.trim();
      if (!session) {
        // A folder is picked on this Mac, so a session on another host starts where its server puts it
        let path: string | undefined;
        if (!values.host) {
          if (values.newFolder) {
            const folder = values.folder.trim() || label;
            if (!folder) {
              busy.current = false;
              setValidationError("folder", "Name the folder, or the session");
              return;
            }
            path = join(root, folder);
          } else {
            path = values.directory?.[0] || root;
            if (!isDirectory(path)) {
              busy.current = false;
              setValidationError("directory", "This folder doesn't exist");
              return;
            }
          }
        }
        setLoading(true);
        // When the list can't be read, creating the session says why
        if (label && preferences.uniqueNames && (await isTaken(values.host, label).catch(() => false))) {
          busy.current = false;
          setLoading(false);
          setValidationError("name", "A session with this name already exists");
          return;
        }
        try {
          if (path && values.newFolder) mkdirSync(path, { recursive: true });
        } catch (error) {
          busy.current = false;
          setLoading(false);
          await showFailureToast(error, { title: "Couldn't Create the Folder" });
          return;
        }
        // The form stays open with what was typed until the session exists
        // As its own command there is nothing to go back to, so the form empties for another session
        const done = atRoot ? () => reset({ ...values, name: "", folder: "" }) : pop;
        const command = values.command === NONE ? "" : values.custom.trim();
        const target = { label: label || undefined, path, command: command || undefined };
        const created = await reveal(label || "a new session", values.host, target, done);
        if (!created || atRoot) {
          busy.current = false;
          setLoading(false);
        }
        return;
      }
      setLoading(true);
      try {
        await call(session.host, session.id, "session.set_label", { label });
        pop();
      } catch (error) {
        busy.current = false;
        setLoading(false);
        await showFailureToast(error, { title: "Couldn't Rename the Session" });
      }
    },
  });

  const edited = !session && values.command !== NONE ? values.custom.trim() : "";
  // A command to save is one that isn't among the commands yet
  const typed = presets.includes(edited) ? "" : edited;
  // An extension can't write its own preferences, so the new list goes there by the clipboard
  const saveCommand = async () => {
    const list = withCommand(typed);
    if (!list) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't Save the Command",
        message: typed.includes(";;") ? "It has ;; in it, which separates the commands." : "It is already saved.",
      });
      return;
    }
    await Clipboard.copy(list);
    await showToast({ title: "Copied Your Commands", message: "Paste them into New Tab Commands." });
    await openExtensionPreferences();
  };

  return (
    <Form
      isLoading={isLoading || loadingHosts}
      // At the root Raycast shows the command's own title
      navigationTitle={atRoot ? undefined : session ? `Rename ${session.label}` : "New Session"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={session ? "Rename Session" : "Create Session"}
            icon={session ? Icon.Pencil : Icon.Plus}
            onSubmit={handleSubmit}
          />
          {typed && (
            <Action
              title="Save Command in Preferences"
              icon={Icon.SaveDocument}
              shortcut={Keyboard.Shortcut.Common.Save}
              onAction={saveCommand}
            />
          )}
          {!session && (
            <Action
              title="Open Extension Preferences"
              icon={Icon.Gear}
              shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
              onAction={openExtensionPreferences}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.TextField
        title="Name"
        placeholder={session ? "Session name" : "Leave empty and Rex picks a name"}
        {...itemProps.name}
      />
      {!session && hosts.length > 0 && (
        <Form.Dropdown title="Host" {...itemProps.host}>
          <Form.Dropdown.Item title="This Mac" value="" icon={Icon.Monitor} />
          {hosts.map((label) => (
            <Form.Dropdown.Item key={label} title={label} value={label} icon={Icon.Network} />
          ))}
        </Form.Dropdown>
      )}
      {!session && !values.host && (
        <>
          <Form.Checkbox title="Folder" label="Create New Folder" {...itemProps.newFolder} />
          {values.newFolder ? (
            <Form.TextField
              title="Folder Name"
              placeholder={values.name.trim() || "Defaults to the session name"}
              info={`The session starts in a new folder created in ${root}`}
              {...itemProps.folder}
            />
          ) : (
            <Form.FilePicker
              title="Session Folder"
              allowMultipleSelection={false}
              canChooseDirectories
              canChooseFiles={false}
              {...itemProps.directory}
            />
          )}
        </>
      )}
      {!session && (
        <Form.Dropdown
          title="Command"
          info="Typed into the session's first tab. The commands to choose from, and which one is first, are set in New Tab Commands, in the preferences."
          {...itemProps.command}
          onChange={(command) => {
            itemProps.command.onChange?.(command);
            // The chosen command goes into the field below, to run as it is or edited for this session
            if (command === CUSTOM) setValue("custom", "");
            else if (command !== NONE) setValue("custom", presets[Number(command.slice(PRESET.length))] ?? "");
          }}
        >
          {presets.map((command, index) => (
            <Form.Dropdown.Item key={command} title={command} value={`${PRESET}${index}`} />
          ))}
          <Form.Dropdown.Item title="Custom…" value={CUSTOM} />
          <Form.Dropdown.Item title="None" value={NONE} />
        </Form.Dropdown>
      )}
      {!session && values.command !== NONE && (
        <Form.TextField
          title={values.command === CUSTOM ? "Custom Command" : "Edit Command"}
          placeholder="claude"
          info="Editing the command changes this session only: the saved commands are set in New Tab Commands, in the preferences. Save Command in Preferences (⌘S) copies your commands with this one added, to paste there."
          {...itemProps.custom}
        />
      )}
    </Form>
  );
}
