import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Keyboard,
  LaunchProps,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useState } from "react";

import { resolveFolder, saveTweetMedia } from "./lib/save-tweet-media";
import type { SavedFile } from "./lib/save-tweet-media";
import { parseTweetUrl } from "./lib/twitter";

interface FormValues {
  postUrl: string;
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Index }>) {
  const prefs = getPreferenceValues<Preferences>();
  const downloadFolder = resolveFolder(prefs.downloadFolder);
  const initialUrl = (props.arguments?.url ?? "").trim();
  const [lastFile, setLastFile] = useState<SavedFile>();

  const { handleSubmit, itemProps, setValue, values } = useForm<FormValues>({
    initialValues: { postUrl: initialUrl },
    validation: {
      postUrl: (value) => {
        if (!value || !value.trim()) return "Required";
        if (!parseTweetUrl(value)) return "Not a valid X/Twitter status URL";
      },
    },
    onSubmit: async ({ postUrl }) => {
      const parsed = parseTweetUrl(postUrl);
      if (!parsed) return;
      const result = await saveTweetMedia(parsed, prefs, downloadFolder);
      if (result) setLastFile(result.lastFile);
    },
  });

  useEffect(() => {
    if (initialUrl) return;
    let cancelled = false;
    Clipboard.readText().then((text) => {
      if (cancelled) return;
      if (text && parseTweetUrl(text) && !values.postUrl) {
        setValue("postUrl", text.trim());
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Download} title="Download Media" onSubmit={handleSubmit} />
          {lastFile && (
            <ActionPanel.Section title="Downloaded">
              <Action.Open
                icon={lastFile.kind === "image" ? Icon.Image : Icon.Video}
                title="Open File"
                target={lastFile.path}
                shortcut={Keyboard.Shortcut.Common.Open}
              />
              <Action.CopyToClipboard
                icon={Icon.Clipboard}
                title="Copy File to Clipboard"
                content={{ file: lastFile.path }}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action.ShowInFinder icon={Icon.Finder} title="Show in Finder" path={lastFile.path} />
            </ActionPanel.Section>
          )}
          <ActionPanel.Section title="Folder">
            <Action.ShowInFinder
              icon={Icon.Folder}
              title="Open Download Folder"
              path={downloadFolder}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "f" },
                Windows: { modifiers: ["ctrl", "shift"], key: "f" },
              }}
            />
            <Action
              icon={Icon.Gear}
              title="Change Default Folder…"
              onAction={openExtensionPreferences}
              shortcut={Keyboard.Shortcut.Common.Edit}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    >
      <Form.Description
        title="X/Twitter Video Downloader"
        text={`Paste a post URL to download its images and videos. Saving to: ${downloadFolder}`}
      />
      <Form.TextField
        {...itemProps.postUrl}
        title="Post URL"
        placeholder="https://x.com/username/status/1234567890"
        autoFocus
      />
    </Form>
  );
}
