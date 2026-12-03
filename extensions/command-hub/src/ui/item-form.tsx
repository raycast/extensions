import { useState } from "react";
import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { existsSync } from "node:fs";
import type { Catalog, DiscoveredRaycastCommand } from "../domain/catalog";
import { isRaycastCommandDeeplink, isSafeExternalUrl, isScriptCommandDeeplink } from "../domain/deeplinks";
import { sortSections } from "../domain/order";
import type { HubConfig, HubItem, ItemDraft, ItemType } from "../domain/types";
import { ITEM_TYPES, TYPE_LABELS } from "../domain/types";
import { inspectScriptCommand } from "../discovery/scripts";
import { normalizeAbsolutePath } from "../utils/paths";
import { splitList, truncate } from "../utils/strings";
import { showError } from "./toast";

const CUSTOM = "__custom__";

const TYPE_ICONS: Record<ItemType, Icon> = {
  application: Icon.AppWindow,
  "raycast-command": Icon.CommandSymbol,
  "script-command": Icon.Terminal,
  url: Icon.Link,
  file: Icon.TextDocument,
};

type Values = {
  type: string;
  title: string;
  sectionId: string;
  description: string;
  keywords: string;
  aliases: string;
  applicationPath: string;
  commandSelection: string;
  commandDeeplink: string;
  scriptSelection: string;
  scriptPath: string;
  scriptDeeplink: string;
  url: string;
  filePaths: string[];
};

interface ItemFormProps {
  config: HubConfig;
  catalog: Catalog;
  item?: HubItem;
  defaultSectionId?: string;
  onSubmit: (draft: ItemDraft) => Promise<void>;
}

function initialTargetPath(item: HubItem | undefined, type: ItemType): string {
  if (!item) return "";
  if (type === "application" && item.type === "application") return item.target.path;
  if (type === "file" && item.type === "file") return item.target.path;
  if (type === "url" && item.type === "url") return item.target.url;
  return "";
}

export function ItemForm({ config, catalog, item, defaultSectionId, onSubmit }: ItemFormProps) {
  const { pop } = useNavigation();
  const sections = sortSections(config.sections);
  const initialType = item?.type ?? "application";
  const [itemType, setItemType] = useState<ItemType>(initialType);
  const [title, setTitle] = useState(item?.title ?? "");
  const [applicationPath, setApplicationPath] = useState(
    item?.type === "application" ? item.target.path : (catalog.applications[0]?.path ?? ""),
  );
  const currentCommand = item?.type === "raycast-command" ? item.target : undefined;
  const currentCommandId =
    currentCommand?.ownerOrAuthor && currentCommand.extensionName && currentCommand.commandName
      ? `${currentCommand.ownerOrAuthor}/${currentCommand.extensionName}/${currentCommand.commandName}`
      : undefined;
  const [commandSelection, setCommandSelection] = useState(
    currentCommandId ?? (currentCommand?.deeplink ? CUSTOM : (catalog.commands[0]?.id ?? CUSTOM)),
  );
  const currentScriptPath = item?.type === "script-command" ? item.target.path : undefined;
  const [scriptSelection, setScriptSelection] = useState(currentScriptPath ?? catalog.scripts[0]?.path ?? CUSTOM);

  const initialSectionId = item?.sectionId ?? defaultSectionId ?? sections[0]?.id ?? "";
  const sourcePath = initialTargetPath(item, "file");
  const urlValue = item?.type === "url" ? item.target.url : "";

  const commandGroups = new Map<string, DiscoveredRaycastCommand[]>();
  for (const command of catalog.commands) {
    const group = commandGroups.get(command.extensionTitle) ?? [];
    group.push(command);
    commandGroups.set(command.extensionTitle, group);
  }
  const currentCommandMissing =
    currentCommandId !== undefined && !catalog.commands.some((command) => command.id === currentCommandId);
  const currentScriptMissing =
    currentScriptPath !== undefined && !catalog.scripts.some((script) => script.path === currentScriptPath);
  const currentAppMissing = applicationPath !== "" && !catalog.applications.some((app) => app.path === applicationPath);

  const { handleSubmit: validateSubmit, itemProps } = useForm<Values>({
    validation: { title: FormValidation.Required },
    onSubmit: handleSubmit,
  });

  async function buildDraft(type: ItemType, values: Values): Promise<ItemDraft> {
    const titleValue = values.title?.trim() ?? "";
    if (!titleValue) throw new Error("A title is required.");
    const sectionId = values.sectionId || initialSectionId;
    if (!sectionId || !config.sections.some((section) => section.id === sectionId)) {
      throw new Error("Choose a section for this item.");
    }
    const common = {
      title: titleValue,
      sectionId,
      icon: item?.icon ?? "",
      description: values.description?.trim() ?? "",
      keywords: splitList(values.keywords ?? ""),
      aliases: splitList(values.aliases ?? ""),
    };

    switch (type) {
      case "application": {
        const path = normalizeAbsolutePath(values.applicationPath || applicationPath);
        if (!path || !existsSync(path)) throw new Error("Choose an installed application.");
        const app = catalog.applications.find((candidate) => candidate.path === path);
        const bundleId =
          app?.bundleId ??
          (item?.type === "application" && item.target.path === path ? item.target.bundleId : undefined);
        return { ...common, type, target: { path, bundleId } };
      }
      case "raycast-command": {
        const selection = values.commandSelection || commandSelection;
        if (selection === CUSTOM) {
          const deeplink = (values.commandDeeplink ?? "").trim();
          if (!deeplink || !isRaycastCommandDeeplink(deeplink)) {
            throw new Error("Paste a valid Raycast command deeplink copied from the command's action panel.");
          }
          return { ...common, type, target: { deeplink } };
        }
        const found = catalog.commands.find((command) => command.id === selection);
        if (found) {
          return {
            ...common,
            type,
            target: {
              ownerOrAuthor: found.ownerOrAuthor,
              extensionName: found.extensionName,
              commandName: found.commandName,
              extensionTitle: found.extensionTitle,
              commandTitle: found.commandTitle,
            },
          };
        }
        if (currentCommand && currentCommandId === selection) {
          return { ...common, type, target: currentCommand };
        }
        throw new Error("The selected Raycast command could not be found in the installed manifests.");
      }
      case "script-command": {
        const selection = values.scriptSelection || scriptSelection;
        const rawPath = selection === CUSTOM ? (values.scriptPath ?? "") : selection || currentScriptPath || "";
        const path = normalizeAbsolutePath(rawPath);
        if (!path) throw new Error("Choose a script file.");
        const inspected = await inspectScriptCommand(path);
        if (!inspected.ok || !inspected.script) {
          throw new Error(inspected.error ?? "This is not a valid Raycast script command.");
        }
        const rawDeeplink =
          (values.scriptDeeplink ?? "").trim() ||
          (item?.type === "script-command" && item.target.path === path ? (item.target.deeplink ?? "") : "");
        if (rawDeeplink && !isScriptCommandDeeplink(rawDeeplink)) {
          throw new Error("The script deeplink is not a valid Raycast script command link.");
        }
        return {
          ...common,
          title: common.title || inspected.script.title,
          type,
          target: {
            path,
            commandSlug: inspected.script.commandSlug,
            packageName: inspected.script.packageName,
            deeplink: rawDeeplink || undefined,
          },
        };
      }
      case "url": {
        const rawUrl = (values.url ?? "").trim();
        if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
          throw new Error("Enter a valid URL with a supported scheme.");
        }
        if (new URL(rawUrl).protocol.toLocaleLowerCase().startsWith("raycast")) {
          throw new Error("Use the Raycast Command or Script Command type for raycast:// links.");
        }
        return { ...common, type, target: { url: rawUrl } };
      }
      case "file": {
        const rawPath = values.filePaths?.[0] ?? "";
        const path = normalizeAbsolutePath(rawPath);
        if (!path || !existsSync(path)) throw new Error("Choose an existing file or folder.");
        return { ...common, type, target: { path } };
      }
    }
  }

  async function handleSubmit(values: Values) {
    const parsedType = (ITEM_TYPES as readonly string[]).includes(values.type) ? (values.type as ItemType) : itemType;
    try {
      const draft = await buildDraft(parsedType, values);
      await onSubmit(draft);
      pop();
    } catch (error) {
      await showError("Could not save item", error);
      return false;
    }
  }

  function applicationTitle(path: string): string {
    return catalog.applications.find((app) => app.path === path)?.name ?? "";
  }

  return (
    <Form
      navigationTitle={item ? `Edit ${item.title}` : "Add Item"}
      actions={
        <ActionPanel>
          <Action.SubmitForm<Values>
            title={item ? "Save Item" : "Add Item"}
            icon={item ? Icon.Checkmark : Icon.Plus}
            onSubmit={validateSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="type"
        title="Type"
        defaultValue={initialType}
        onChange={(value) =>
          setItemType((ITEM_TYPES as readonly string[]).includes(value) ? (value as ItemType) : itemType)
        }
      >
        {ITEM_TYPES.map((type) => (
          <Form.Dropdown.Item key={type} value={type} title={TYPE_LABELS[type]} icon={TYPE_ICONS[type]} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Title"
        placeholder="Name shown in Command Hub"
        {...itemProps.title}
        value={title}
        onChange={(value) => {
          setTitle(value);
        }}
        autoFocus
      />
      <Form.Dropdown id="sectionId" title="Section" defaultValue={initialSectionId}>
        {sections.map((section) => (
          <Form.Dropdown.Item key={section.id} value={section.id} title={section.title} icon={Icon.Folder} />
        ))}
      </Form.Dropdown>

      {itemType === "application" && (
        <>
          <Form.Dropdown
            id="applicationPath"
            title="Application"
            defaultValue={applicationPath}
            onChange={(value) => {
              setApplicationPath(value);
              const name = applicationTitle(value);
              if (name && !title.trim()) setTitle(name);
            }}
            info="Only applications discovered by Raycast are listed."
          >
            {currentAppMissing && (
              <Form.Dropdown.Item
                value={applicationPath}
                title={`${item?.title ?? applicationPath} (configured)`}
                icon={Icon.AppWindow}
              />
            )}
            {catalog.applications.map((app) => (
              <Form.Dropdown.Item
                key={app.path}
                value={app.path}
                title={app.name}
                icon={{ fileIcon: app.path }}
                keywords={[app.bundleId ?? ""]}
              />
            ))}
          </Form.Dropdown>
          {catalog.applications.length === 0 && (
            <Form.Description
              title="No applications found"
              text="Raycast did not return any applications. You can still use URL, File, and command types."
            />
          )}
        </>
      )}

      {itemType === "raycast-command" && (
        <>
          <Form.Dropdown
            id="commandSelection"
            title="Raycast Command"
            defaultValue={commandSelection}
            onChange={(value) => {
              setCommandSelection(value);
              const command = catalog.commands.find((candidate) => candidate.id === value);
              if (command && !title.trim()) setTitle(command.commandTitle);
            }}
            info="Discovered from installed extension manifests in ~/.config/raycast/extensions."
          >
            {currentCommandMissing && currentCommandId && (
              <Form.Dropdown.Item
                value={currentCommandId}
                title={`${currentCommand?.commandTitle ?? item?.title ?? "Configured command"} (configured)`}
                icon={Icon.CommandSymbol}
              />
            )}
            {[...commandGroups.entries()].map(([extensionTitle, commands]) => (
              <Form.Dropdown.Section key={extensionTitle} title={extensionTitle}>
                {commands.map((command) => (
                  <Form.Dropdown.Item
                    key={command.id}
                    value={command.id}
                    title={command.commandTitle}
                    icon={Icon.CommandSymbol}
                    keywords={[command.extensionName, ...command.categories]}
                  />
                ))}
              </Form.Dropdown.Section>
            ))}
            <Form.Dropdown.Item value={CUSTOM} title="Custom deeplink…" icon={Icon.Link} />
          </Form.Dropdown>
          {commandSelection === CUSTOM && (
            <Form.TextField
              id="commandDeeplink"
              title="Deeplink"
              placeholder="raycast://extensions/…"
              defaultValue={currentCommand?.deeplink ?? ""}
              info="In Raycast, open the command and use Copy Deeplink. Only raycast:// command links are accepted."
            />
          )}
          <Form.Description
            title="Installed commands"
            text="Manifests only prove that an extension is installed. Raycast does not expose whether an extension or command is disabled."
          />
        </>
      )}

      {itemType === "script-command" && (
        <>
          <Form.Dropdown
            id="scriptSelection"
            title="Script Command"
            defaultValue={scriptSelection}
            onChange={(value) => {
              setScriptSelection(value);
              const script = catalog.scripts.find((candidate) => candidate.path === value);
              if (script && !title.trim()) setTitle(script.title);
            }}
            info="Discovered from the default Raycast scripts directory. Scripts are read, never executed here."
          >
            {currentScriptMissing && currentScriptPath && (
              <Form.Dropdown.Item
                value={currentScriptPath}
                title={`${item?.title ?? "Configured script"} (configured)`}
                icon={Icon.Terminal}
              />
            )}
            {catalog.scripts.map((script) => (
              <Form.Dropdown.Item
                key={script.path}
                value={script.path}
                title={script.title}
                icon={Icon.Terminal}
                keywords={[script.packageName ?? "", script.description]}
              />
            ))}
            <Form.Dropdown.Item value={CUSTOM} title="Custom script path…" icon={Icon.Folder} />
          </Form.Dropdown>
          {scriptSelection === CUSTOM && (
            <>
              <Form.TextField
                id="scriptPath"
                title="Script Path"
                placeholder="/Users/you/.config/raycast/scripts/example.sh"
                defaultValue={currentScriptPath ?? ""}
                info="Absolute path to an executable script with @raycast metadata."
              />
              <Form.TextField
                id="scriptDeeplink"
                title="Deeplink (optional)"
                placeholder="raycast://extensions/raycast/script-commands/…"
                defaultValue={item?.type === "script-command" ? (item.target.deeplink ?? "") : ""}
                info="Useful when the script lives in a custom scripts directory."
              />
            </>
          )}
          <Form.Description
            title="Script directories"
            text="Only the default scripts directory is scanned. Custom directories must be added manually and enabled in Raycast."
          />
        </>
      )}

      {itemType === "url" && (
        <Form.TextField
          id="url"
          title="URL"
          placeholder="https://example.com"
          defaultValue={urlValue}
          info="http, https and custom app schemes are supported. file:, javascript: and data: URLs are rejected."
        />
      )}

      {itemType === "file" && (
        <Form.FilePicker
          id="filePaths"
          title="File or Folder"
          defaultValue={sourcePath ? [sourcePath] : undefined}
          canChooseFiles
          canChooseDirectories
          allowMultipleSelection={false}
          info="The file or folder is opened with the macOS default application."
        />
      )}

      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Optional notes shown as the subtitle"
        defaultValue={item?.description ?? ""}
      />
      <Form.TextField
        id="keywords"
        title="Keywords"
        placeholder="Comma-separated, e.g. openai, assistant"
        defaultValue={item?.keywords.join(", ") ?? ""}
      />
      <Form.TextField
        id="aliases"
        title="Aliases"
        placeholder="Comma-separated alternative names"
        defaultValue={item?.aliases.join(", ") ?? ""}
        info="Search covers title, description, section, aliases, keywords and type."
      />
      <Form.Description
        title="Search tip"
        text={`${truncate(item?.title ?? title, 60) || "Your item"} will be searchable by its section title and aliases too.`}
      />
    </Form>
  );
}
