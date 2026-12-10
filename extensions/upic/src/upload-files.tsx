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
import { useForm } from "@raycast/utils";
import {
  formatUploadedLinks,
  uploadFilesWithUPic,
  type CopyFormat,
} from "./upic";

interface FormValues {
  files: string[];
  destinationName: string;
  shortcutName: string;
  copyFormat: string;
}

export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const [isLoading, setIsLoading] = useState(false);

  const { handleSubmit, itemProps } = useForm<FormValues>({
    initialValues: {
      files: [],
      copyFormat: prefs.copyFormat ?? "url",
      destinationName: prefs.destinationName ?? "",
      shortcutName: prefs.shortcutName ?? "",
    },
    validation: {
      files(value) {
        const regularFiles = (value || []).filter(
          (p) => fs.existsSync(p) && fs.statSync(p).isFile(),
        );
        if (regularFiles.length === 0) {
          return "Select at least one file";
        }
      },
    },
    async onSubmit(values) {
      const regularFiles = (values.files || []).filter(
        (p) => fs.existsSync(p) && fs.statSync(p).isFile(),
      );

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
          destinationName: values.destinationName || prefs.destinationName,
          shortcutName: values.shortcutName || prefs.shortcutName,
        });
        const copyFormat: CopyFormat =
          values.copyFormat === "markdown" ? "markdown" : "url";
        const output = formatUploadedLinks(regularFiles, urls, copyFormat);
        await Clipboard.copy(output);
        await toast.hide();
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
    },
  });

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
        title="Files"
        allowMultipleSelection
        canChooseDirectories={false}
        {...itemProps.files}
      />
      <Form.Dropdown title="Link Format" {...itemProps.copyFormat}>
        <Form.Dropdown.Item value="url" title="URL" />
        <Form.Dropdown.Item value="markdown" title="Markdown" />
      </Form.Dropdown>
      <Form.TextField
        title="Destination Name"
        placeholder="Use uPic default destination (CLI / Local Service)"
        {...itemProps.destinationName}
      />
      <Form.TextField
        title="Shortcut Name (Optional)"
        placeholder="Fallback only when Local Service is off"
        {...itemProps.shortcutName}
      />
    </Form>
  );
}
