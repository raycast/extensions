import { useEffect, useState } from "react";

import { Action, ActionPanel, Form, Icon, Toast, getSelectedFinderItems, showToast } from "@raycast/api";
import { useForm } from "@raycast/utils";

import { openListAfterSaving } from "@/utils/commands";
import { costFilesError, uploadCostFiles, uploadSummary } from "@/utils/costFiles";

export function UploadCost() {
  const [isUploading, setIsUploading] = useState(false);

  const { handleSubmit, itemProps, setValue } = useForm<{ files: string[] }>({
    async onSubmit({ files }) {
      if (isUploading) return;

      setIsUploading(true);
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: files.length === 1 ? "Uploading file" : `Uploading ${files.length} files`,
      });
      const result = await uploadCostFiles(files);
      setIsUploading(false);

      if (result.failed.length === 0 && result.unconfirmed.length === 0) {
        toast.style = Toast.Style.Success;
        toast.title = files.length === 1 ? "Successfully uploaded file 🎉" : `Uploaded ${files.length} files 🎉`;
        await openListAfterSaving("search_costs", "The files were uploaded");
        return;
      }

      // Only what inFakt surely does not have can be uploaded again.
      setValue(
        "files",
        result.failed.map(({ file }) => file),
      );
      Object.assign(toast, { style: Toast.Style.Failure, ...uploadSummary(result) });
    },
    initialValues: { files: [] },
    validation: { files: costFilesError },
  });

  useEffect(() => {
    getSelectedFinderItems()
      .then((items) => {
        const selected = items.map(({ path }) => path).filter((file) => !costFilesError([file]));
        // Keep files chosen in the meantime.
        setValue("files", (files) => (files.length ? files : selected));
      })
      // Finder is not the frontmost app, so there is nothing to fill in.
      .catch(() => {});
  }, []);

  return (
    <Form
      isLoading={isUploading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Upload Cost" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.FilePicker autoFocus title="Files" info="PDF, JPG or PNG, up to 15 MB each." {...itemProps.files} />

      <Form.Description text="The files will wait in inFakt to be entered into the books." />
    </Form>
  );
}
