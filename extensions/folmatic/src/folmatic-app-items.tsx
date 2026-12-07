import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { existsSync } from "node:fs";
import { basename, dirname } from "node:path";
import { PathActions } from "./folmatic-actions";
import {
  appState,
  automation,
  currentFolder,
  paneLayouts,
  convertPresets,
  renamePresets,
  runFolmaticCommand,
  servers,
} from "./folmatic";
import { matches } from "./folmatic-items";
import { expandTilde, tildify } from "./paths";

/*
 * List items for the hub's features about the app's own named things: pane layouts,
 * Batch Rename presets, servers, Automation rules and the Collection.
 */

const here = () => {
  const folder = currentFolder();
  return folder ? tildify(folder) : "the current folder";
};

const settingsAction = (title: string, tab: string) => (
  <Action
    title={title}
    icon={Icon.Gear}
    onAction={() => runFolmaticCommand("app.settings", { tab })}
  />
);

/** One item that runs an app command (`↵`). */
function CommandItem(props: {
  title: string;
  subtitle?: string;
  icon: Icon;
  id: string;
  args?: Record<string, string>;
}) {
  return (
    <List.Item
      title={props.title}
      subtitle={props.subtitle}
      icon={props.icon}
      actions={
        <ActionPanel>
          <Action
            title="Run in Folmatic"
            icon={Icon.Play}
            onAction={() => runFolmaticCommand(props.id, props.args)}
          />
        </ActionPanel>
      }
    />
  );
}

// MARK: Pane layouts

export function LayoutItems({ filter }: { filter: string }) {
  const layouts = paneLayouts().filter((l) =>
    matches(filter, l.name, l.layout),
  );
  return (
    <>
      <List.EmptyView
        icon={Icon.AppWindowGrid2x2}
        title="No pane layouts"
        description="Add some in Folmatic: Settings → Layouts → Pane Layouts."
      />
      <List.Section title="Pane Layouts" subtitle="the front window">
        {layouts.map((layout) => (
          <List.Item
            key={layout.name}
            title={layout.name}
            subtitle={layout.layout}
            icon={Icon.AppWindowGrid2x2}
            actions={
              <ActionPanel>
                <Action
                  title="Use in Folmatic"
                  icon={Icon.AppWindowGrid2x2}
                  onAction={() =>
                    runFolmaticCommand("pane.layout", { layout: layout.name })
                  }
                />
                {settingsAction("Edit Pane Layouts", "layout")}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {matches(filter, "multiple panes switch") && (
        <List.Section title="Panes">
          <CommandItem
            title="Turn Multiple Panes On or Off"
            icon={Icon.AppWindowSidebarLeft}
            id="pane.toggleDual"
          />
          <CommandItem
            title="Switch to Next Pane"
            icon={Icon.Switch}
            id="pane.switch"
          />
        </List.Section>
      )}
    </>
  );
}

// MARK: Batch Rename presets

export function RenamePresetItems({ filter }: { filter: string }) {
  const presets = renamePresets().filter((p) => matches(filter, p.name));
  const selected = appState().selection?.length ?? 0;
  const selection =
    selected === 1 ? "the selected item" : `the ${selected} selected items`;
  return (
    <>
      <List.EmptyView
        icon={Icon.Text}
        title="No rename presets"
        description="Save one in Folmatic's Batch Rename window (renames.yaml → presets)."
      />
      <List.Section
        title="Presets"
        subtitle={
          selected > 0
            ? `rename ${selection}`
            : "select items in Folmatic first"
        }
      >
        {presets.map((preset) => (
          <List.Item
            key={preset.name}
            title={preset.name}
            icon={Icon.Text}
            actions={
              <ActionPanel>
                <Action
                  title="Rename Selection"
                  icon={Icon.Text}
                  onAction={() =>
                    runFolmaticCommand("file.renameWith", {
                      preset: preset.name,
                    })
                  }
                />
                <Action
                  title="Open in Batch Rename"
                  icon={Icon.AppWindow}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() =>
                    runFolmaticCommand("file.batchRename", {
                      preset: preset.name,
                    })
                  }
                />
                {settingsAction("Batch Rename Settings", "rename")}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {matches(filter, "batch rename window") && (
        <List.Section title="Batch Rename">
          <CommandItem
            title="Open Batch Rename"
            subtitle={selected > 0 ? `with ${selection}` : undefined}
            icon={Icon.AppWindow}
            id="file.batchRename"
          />
        </List.Section>
      )}
    </>
  );
}

// MARK: Image Converter presets

export function ConvertPresetItems({ filter }: { filter: string }) {
  const presets = convertPresets().filter((p) => matches(filter, p.name));
  const selected = appState().selection?.length ?? 0;
  const selection =
    selected === 1 ? "the selected item" : `the ${selected} selected items`;
  return (
    <>
      <List.EmptyView
        icon={Icon.Image}
        title="No convert presets"
        description="Save one in Folmatic's Image Converter window (converts.yaml → presets)."
      />
      <List.Section
        title="Presets"
        subtitle={
          selected > 0
            ? `convert ${selection}`
            : "select images or folders in Folmatic first"
        }
      >
        {presets.map((preset) => (
          <List.Item
            key={preset.name}
            title={preset.name}
            icon={Icon.Image}
            actions={
              <ActionPanel>
                <Action
                  title="Convert Selection"
                  icon={Icon.Image}
                  onAction={() =>
                    runFolmaticCommand("file.convertWith", {
                      preset: preset.name,
                    })
                  }
                />
                <Action
                  title="Open in Image Converter"
                  icon={Icon.AppWindow}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() =>
                    runFolmaticCommand("file.imageConverter", {
                      preset: preset.name,
                    })
                  }
                />
                {settingsAction("Image Converter Settings", "convert")}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {matches(filter, "image converter window batch convert") && (
        <List.Section title="Image Converter">
          <CommandItem
            title="Open Image Converter"
            subtitle={selected > 0 ? `with ${selection}` : undefined}
            icon={Icon.AppWindow}
            id="file.imageConverter"
          />
        </List.Section>
      )}
    </>
  );
}

// MARK: Servers

const SERVER_TYPES: [string, string][] = [
  ["sftp", "SFTP"],
  ["ftp", "FTP"],
  ["smb", "SMB"],
  ["webdav", "WebDAV"],
  ["s3", "Amazon S3"],
  ["dropbox", "Dropbox"],
  ["oneDrive", "OneDrive"],
  ["googleDrive", "Google Drive"],
  ["box", "Box"],
];

const serverType = (type?: string) =>
  SERVER_TYPES.find(
    ([key]) => key.toLowerCase() === type?.toLowerCase(),
  )?.[1] ?? type;

export function ServerItems({ filter }: { filter: string }) {
  const list = servers().filter((s) =>
    matches(filter, s.name, s.host, s.type, serverType(s.type)),
  );
  const kinds = SERVER_TYPES.filter(([key, title]) =>
    matches(filter, "add", key, title),
  );
  return (
    <>
      <List.Section title="Servers">
        {list.map((server) => (
          <List.Item
            key={server.name}
            title={server.name}
            subtitle={
              [server.user, server.host].filter(Boolean).join("@") ||
              server.path
            }
            icon={Icon.Globe}
            accessories={
              server.type ? [{ tag: serverType(server.type) ?? "" }] : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="Connect"
                  icon={Icon.Plug}
                  onAction={() =>
                    runFolmaticCommand("server.connect", { name: server.name })
                  }
                />
                <Action
                  title="Connect in Other Pane"
                  icon={Icon.AppWindowSidebarRight}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() =>
                    runFolmaticCommand("server.connect", {
                      name: server.name,
                      pane: "other",
                    })
                  }
                />
                <Action
                  title="Disconnect"
                  icon={Icon.Eject}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                  onAction={() =>
                    runFolmaticCommand("server.disconnect", {
                      name: server.name,
                    })
                  }
                />
                {settingsAction("Edit Servers", "servers")}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {kinds.length > 0 && (
        <List.Section title="Add Server">
          {kinds.map(([type, title]) => (
            <CommandItem
              key={type}
              title={`Add ${title} Server…`}
              icon={Icon.Plus}
              id="server.add"
              args={{ type }}
            />
          ))}
        </List.Section>
      )}
      {matches(filter, "transfer queue") && (
        <List.Section title="Transfers">
          <CommandItem
            title="Show or Hide Transfer Queue"
            icon={Icon.Upload}
            id="transfers.toggle"
          />
        </List.Section>
      )}
    </>
  );
}

// MARK: Automation rules

export function RuleItems({ filter }: { filter: string }) {
  const { rules, enabled } = automation();
  const shown = rules.filter((r) =>
    matches(filter, r.name, ...(r.folders ?? [])),
  );
  return (
    <>
      <List.Section
        title="Rules"
        subtitle={enabled ? "run automatically" : "run only when you ask"}
      >
        {shown.map((rule) => (
          <List.Item
            key={rule.name}
            title={rule.name}
            subtitle={(rule.folders ?? []).join(", ")}
            icon={Icon.Wand}
            accessories={
              rule.enabled === false
                ? [{ tag: { value: "Off", color: Color.SecondaryText } }]
                : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="Run Rule Now"
                  icon={Icon.Play}
                  onAction={() =>
                    runFolmaticCommand("automation.run", { rule: rule.name })
                  }
                />
                <Action
                  title="Edit in Automation"
                  icon={Icon.Pencil}
                  shortcut={{ modifiers: ["cmd"], key: "return" }}
                  onAction={() =>
                    runFolmaticCommand("automation.open", { rule: rule.name })
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Automation">
        {matches(filter, "run all rules now") && (
          <CommandItem
            title="Run All Rules Now"
            icon={Icon.Play}
            id="automation.run"
          />
        )}
        {matches(filter, "open automation window") && (
          <CommandItem
            title="Open Automation"
            icon={Icon.Wand}
            id="automation.open"
          />
        )}
        {matches(filter, "new rule folder") && (
          <CommandItem
            title={`New Rule for ${here()}…`}
            icon={Icon.Plus}
            id="automation.newRule"
          />
        )}
        {matches(filter, "automatic turn on off") && (
          <CommandItem
            title={
              enabled ? "Turn Off Automatic Rules" : "Turn On Automatic Rules"
            }
            icon={enabled ? Icon.Pause : Icon.Play}
            id="automation.toggle"
          />
        )}
      </List.Section>
    </>
  );
}

// MARK: Collection

const COLLECTION_ACTIONS: [string, string, Icon][] = [
  ["compress", "Compress", Icon.Box],
  ["share", "Share", Icon.Upload],
  ["openAsTab", "Show in New Tab", Icon.Plus],
  ["batchRename", "Batch Rename", Icon.Text],
  ["imageConverter", "Image Converter", Icon.Image],
  ["tags", "Tags", Icon.Tag],
  ["openWith", "Open With", Icon.AppWindow],
  ["services", "Services", Icon.Gear],
  ["openInEditor", "Open in Editor", Icon.Code],
  ["quickLook", "Quick Look", Icon.Eye],
  ["copyPaths", "Copy Paths", Icon.Clipboard],
  ["makeAliases", "Make Aliases Here", Icon.Link],
  ["trash", "Move to Trash", Icon.Trash],
];

export function CollectionItems({ filter }: { filter: string }) {
  const paths = (appState().collection ?? []).map(expandTilde);
  const shown = paths.filter((path) => matches(filter, basename(path), path));
  const count = paths.length;
  const all =
    count === 1 ? "the collected item" : `the ${count} collected items`;
  const commands: [string, string, Icon, Record<string, string>?][] = [
    ["collection.copyHere", `Copy Here (${here()})`, Icon.CopyClipboard],
    ["collection.moveHere", `Move Here (${here()})`, Icon.ArrowRight],
    ...COLLECTION_ACTIONS.map(
      ([action, title, icon]): [
        string,
        string,
        Icon,
        Record<string, string>,
      ] => ["collection.run", title, icon, { action }],
    ),
    ["collection.clear", "Clear Collection", Icon.XMarkCircle],
  ];
  return (
    <>
      <List.Section title="Collection" subtitle={count > 0 ? all : "empty"}>
        {shown.map((path) => (
          <List.Item
            key={path}
            title={basename(path)}
            subtitle={tildify(dirname(path))}
            icon={
              existsSync(path) ? { fileIcon: path } : Icon.QuestionMarkCircle
            }
            quickLook={{ path }}
            actions={
              <ActionPanel>
                <PathActions path={path} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title={count > 0 ? `Do with ${all}` : "Collection"}>
        {matches(filter, "add selection") && (
          <CommandItem
            title="Add Selection to Collection"
            icon={Icon.PlusCircle}
            id="collection.add"
          />
        )}
        {count > 0 &&
          commands
            .filter(([, title]) => matches(filter, title))
            .map(([id, title, icon, args]) => (
              <CommandItem
                key={`${id} ${args?.action ?? ""}`}
                title={title}
                icon={icon}
                id={id}
                args={args}
              />
            ))}
        {matches(filter, "show hide collection") && (
          <CommandItem
            title="Show or Hide Collection"
            icon={Icon.Sidebar}
            id="collection.toggle"
          />
        )}
      </List.Section>
    </>
  );
}
