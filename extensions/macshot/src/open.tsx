import { Action, ActionPanel, Form, showToast, Toast } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { basename } from "node:path";
import { closeAfterOpening, openFilesInMacShot } from "./actions";
import { getSelectedFinderPaths, isSupportedFile } from "./utils";

async function openSupportedFiles(paths: string[]) {
  const supported = paths.filter(isSupportedFile);
  const skipped = paths.filter((path) => !supported.includes(path));

  if (supported.length === 0) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unsupported file type",
      message: skipped.map((path) => basename(path)).join(", "),
    });
    return;
  }

  if (!(await openFilesInMacShot(supported))) {
    return;
  }

  await closeAfterOpening(skipped.length);
}

export default function Command() {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string>();

  const hasCheckedFinder = useRef(false);

  useEffect(() => {
    // React Strict Mode runs effects twice, which would open every file twice.
    if (hasCheckedFinder.current) {
      return;
    }
    hasCheckedFinder.current = true;

    async function openFinderSelection() {
      const paths = await getSelectedFinderPaths();
      if (paths.length > 0) {
        await openSupportedFiles(paths);
      }
      setIsLoading(false);
    }
    openFinderSelection();
  }, []);

  async function handleSubmit(values: { files: string[] }) {
    if (values.files.length === 0) {
      setError("Select at least one file");
      return;
    }
    await openSupportedFiles(values.files);
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open in macshot" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Add images or videos, then press Command-Return to open in macshot. Tip: In Finder, select files and run Open File to open them right away." />
      <Form.FilePicker
        id="files"
        title="Files"
        info="Images: PNG, JPEG, TIFF, BMP, GIF, HEIC, WebP, ICNS. Videos: MP4, M4V, MOV."
        allowMultipleSelection
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}
