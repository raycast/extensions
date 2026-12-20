import {
  Action,
  ActionPanel,
  Form,
  getFrontmostApplication,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openCommandPreferences,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { homedir } from "node:os";
import { useRef, useState } from "react";
import { currentCodexChat } from "./adapters/app-links";
import { conversationFile } from "./adapters/codex-file";
import { currentFolder } from "./adapters/finder";
import CodexChatPicker from "./codex-chat-picker";
import {
  captureSource,
  chatSource,
  CopySource,
  exportCopy,
  fileStem,
  FileFormat,
  formats,
  recentFolders,
} from "./files";
import { errorMessage, Link, LinkingError } from "./link";

function ChooseChat({ navigationTitle }: { navigationTitle?: string }) {
  const { push } = useNavigation();
  const pending = useRef(false);
  async function choose(link: Link) {
    if (pending.current) return;
    pending.current = true;
    try {
      const source = await chatSource(link);
      push(<SaveForm source={source} />);
    } catch (error) {
      await showFailureToast(errorMessage(error), { title: "Could Not Open Chat" });
    } finally {
      pending.current = false;
    }
  }
  return <CodexChatPicker navigationTitle={navigationTitle} onChoose={choose} />;
}

function MoreActions() {
  return (
    <ActionPanel.Section>
      <Action.Push
        title="Choose a Codex Chat"
        icon={Icon.Message}
        target={<ChooseChat navigationTitle="Choose a Codex Chat" />}
      />
      <Action title="Configure Save a Copy" icon={Icon.Gear} onAction={openCommandPreferences} />
    </ActionPanel.Section>
  );
}

function SaveForm({ source }: { source: CopySource }) {
  const settings = getPreferenceValues<Preferences.SaveACopy>();
  const choices = Object.keys(source.writers) as FileFormat[];
  const [format, setFormat] = useState(choices[0]);
  const webArchive = format === "html" && !!source.writers.webloc;
  const assetFolder = format === "mdAssets";
  const [name, setName] = useState(fileStem(source.title, choices[0]) || "Untitled");
  const { data: recent = [], isLoading } = usePromise(recentFolders);
  const [selectedFolder, setFolder] = useState<string>();
  const folder = selectedFolder ?? recent[0] ?? "";
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<"finder" | "saving">();
  const pending = useRef(false);

  async function useFinder() {
    if (pending.current) return;
    pending.current = true;
    setBusy("finder");
    setFolder("");
    setPicked([]);
    try {
      const path = await currentFolder();
      setPicked([path]);
    } catch (error) {
      await showFailureToast(errorMessage(error), { title: "Could Not Use Finder Folder" });
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  async function submit(clipboard: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy("saving");
    try {
      const result = await exportCopy(
        source,
        name,
        format,
        clipboard ? "clipboard" : { folder: folder || picked[0] || "", settings },
      );
      const message = clipboard
        ? "Copied"
        : settings.copySavedMarkdown
          ? "Saved and copied a Markdown link to"
          : "Saved";
      const savedName = basename(result.path);
      const label =
        assetFolder && !clipboard && settings.copySavedMarkdown ? `${savedName}/${conversationFile}` : savedName;
      const title = result.warning || `${message} ${label}`;
      // The export has already succeeded even if Raycast cannot display the HUD.
      try {
        await showHUD(title, { popToRootType: webArchive ? PopToRootType.Immediate : PopToRootType.Default });
      } catch {
        await showToast({ style: Toast.Style.Success, title }).catch(() => undefined);
      }
    } catch (error) {
      const message =
        error instanceof LinkingError ? error.message : "Check the folder permissions and available space.";
      // Only a safe message should reach the helper's report action. Safari can hide the toast body.
      await showFailureToast(message, {
        title: webArchive
          ? message
          : clipboard
            ? `Could Not Copy ${assetFolder ? "Folder" : "File"}`
            : "Could Not Save Copy",
        message: webArchive ? "" : message,
      });
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  if (isLoading) return <Form isLoading />;
  return (
    <Form
      isLoading={!!busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save a Copy" icon={Icon.SaveDocument} onSubmit={() => submit(false)} />
          <Action.SubmitForm
            title="Copy to Clipboard"
            icon={Icon.Clipboard}
            shortcut={Keyboard.Shortcut.Common.Copy}
            onSubmit={() => submit(true)}
          />
          <Action
            title="Use Finder Folder"
            icon={Icon.Finder}
            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
            onAction={useFinder}
          />
          <MoreActions />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title={assetFolder ? "Folder Name" : "File Name"}
        value={name}
        onChange={setName}
        placeholder={assetFolder ? "Enter the new folder name" : "Enter a name without the extension"}
      />
      {choices.length > 1 ? (
        <Form.Dropdown id="format" title="Format" value={format} onChange={(value) => setFormat(value as FileFormat)}>
          {choices.map((key) => (
            <Form.Dropdown.Item
              key={key}
              value={key}
              title={key === "html" && source.writers.md ? "Codex Conversation (.html)" : formats[key]}
            />
          ))}
        </Form.Dropdown>
      ) : (
        <Form.Description title="Format" text={formats[format]} />
      )}
      {webArchive && (
        <Form.Description
          text={
            busy === "saving"
              ? "Waiting for SingleFile to finish downloading the current page…"
              : "Pin SingleFile in the browser toolbar and set it to download HTML files."
          }
        />
      )}
      {format === "webloc" && (
        <Form.Description text="This shortcut opens the original URL and needs no SingleFile extension." />
      )}
      {format === "html" && source.writers.md && (
        <Form.Description text="This file includes available images and interactive Codex visualizations. Review it before sharing." />
      )}
      {format === "md" && (
        <Form.Description text="The copy includes local user and assistant messages as text. Review it before sharing." />
      )}
      {assetFolder && (
        <Form.Description
          text={`The folder contains ${conversationFile} and an assets subfolder. Keep them together and review both before sharing.`}
        />
      )}
      <Form.Separator />
      {busy === "finder" && <Form.Description text="Linking is checking the front Finder folder…" />}
      {busy !== "finder" && recent.length > 0 && (
        <Form.Dropdown
          id="recent"
          title="Save In"
          value={folder || "browse"}
          onChange={(value) => setFolder(value === "browse" ? "" : value)}
        >
          {recent.map((path) => (
            <Form.Dropdown.Item
              key={path}
              value={path}
              title={path.startsWith(homedir() + "/") ? "~" + path.slice(homedir().length) : path}
              icon={Icon.Folder}
            />
          ))}
          <Form.Dropdown.Item value="browse" title="Choose Another Folder…" icon={Icon.NewFolder} />
        </Form.Dropdown>
      )}
      {busy !== "finder" && !folder && (
        <Form.FilePicker
          id="folder"
          title={assetFolder ? "Parent Folder" : "Folder"}
          info="Press ⌘⇧G in the macOS folder chooser to enter or paste a path."
          canChooseDirectories
          canChooseFiles={false}
          allowMultipleSelection={false}
          value={picked}
          onChange={setPicked}
        />
      )}
      <Form.Description
        text={`Press ⌘⇧F to use the front Finder folder or ⌘⇧C to copy the ${assetFolder ? "entire folder" : "file"} for pasting.`}
      />
    </Form>
  );
}

async function currentSource() {
  const { bundleId } = await getFrontmostApplication();
  if (bundleId === "com.openai.codex") {
    const chat = await currentCodexChat();
    return chat ? chatSource(chat) : ("picker" as const);
  }
  return captureSource(bundleId || "", getPreferenceValues<Preferences.SaveACopy>().singleFileFolder);
}

export default function Command() {
  const { data: source, error, isLoading, revalidate } = usePromise(currentSource, [], { onError: () => undefined });
  if (source === "picker") return <ChooseChat />;
  if (source) return <SaveForm source={source} />;
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Find an item to save">
      <List.EmptyView
        icon={isLoading ? Icon.SaveDocument : Icon.ExclamationMark}
        title={isLoading ? "Reading Selection…" : "No Item to Save"}
        description={isLoading ? undefined : errorMessage(error)}
        actions={
          <ActionPanel>
            {!isLoading && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />}
            <MoreActions />
          </ActionPanel>
        }
      />
    </List>
  );
}
