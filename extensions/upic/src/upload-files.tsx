import * as fs from "node:fs";
import { useState } from "react";
import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Toast,
  getPreferenceValues,
  popToRoot,
  showHUD,
  showToast,
} from "@raycast/api";
import {
  formatUploadedLinks,
  uploadFilesWithUPic,
  type CopyFormat,
  type UPicPreferences,
} from "./upic";

interface FormValues {
  files: string[];
  shortcutName: string;
  copyFormat: CopyFormat;
}

export default function Command() {
  const prefs = getPreferenceValues<UPicPreferences>();
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(values: FormValues) {
    const regularFiles = (values.files || []).filter(
      (p) => fs.existsSync(p) && fs.statSync(p).isFile(),
    );
    if (regularFiles.length === 0) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select at least one file",
      });
      return;
    }

    setIsLoading(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title:
        regularFiles.length === 1
          ? "Uploading 1 file with uPic…"
          : `Uploading ${regularFiles.length} files with uPic…`,
    });

    try {
      const urls = await uploadFilesWithUPic(regularFiles, {
        scriptPath: prefs.scriptPath,
        shortcutName: values.shortcutName || prefs.shortcutName,
      });
      const output = formatUploadedLinks(
        regularFiles,
        urls,
        values.copyFormat || "url",
      );
      await Clipboard.copy(output);
      toast.hide();
      await showHUD(
        urls.length === 1
          ? "Uploaded 1 file — link copied"
          : `Uploaded ${urls.length} files — links copied`,
      );
      await popToRoot();
    } catch (err) {
      toast.style = Toast.Style.Failure;
      toast.title = "uPic upload failed";
      toast.message = err instanceof Error ? err.message : String(err);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Upload with UPic" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="files"
        title="Files"
        allowMultipleSelection
        canChooseDirectories={false}
      />
      <Form.Dropdown
        id="copyFormat"
        title="Link Format"
        defaultValue={prefs.copyFormat ?? "url"}
      >
        <Form.Dropdown.Item value="url" title="URL" />
        <Form.Dropdown.Item value="markdown" title="Markdown" />
      </Form.Dropdown>
      <Form.TextField
        id="shortcutName"
        title="Shortcut Name"
        placeholder="Auto-detect (Upload with uPic / 通过 uPic 上传)"
        defaultValue={prefs.shortcutName ?? ""}
      />
    </Form>
  );
}
