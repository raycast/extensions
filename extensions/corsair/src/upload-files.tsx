import { statSync } from "node:fs";
import { basename } from "node:path";

import { Action, ActionPanel, Clipboard, Form, Icon, Toast, showToast } from "@raycast/api";
import { useForm, usePromise, withAccessToken } from "@raycast/utils";
import { useEffect } from "react";

import { uploadFile, uploadLink, type UploadedFile } from "./lib/corsair";
import { finderSelection } from "./lib/finder";
import { fullDate, plural, showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

type Values = { files: string[] };

/** What to paste into an AI tool or an app: the id Corsair holds the file under, or its place in the repo. */
const handle = (f: UploadedFile) => f.fileId ?? f.path ?? f.name;

function UploadFiles() {
  const { data: selected, isLoading } = usePromise(finderSelection);
  const { handleSubmit, itemProps, setValue } = useForm<Values>({
    validation: {
      files: (v) => (v && v.length > 0 ? undefined : "Choose at least one file"),
    },
    async onSubmit({ files }) {
      const paths = files.filter((p) => statSync(p).isFile());
      if (paths.length === 0) {
        await showToast({ style: Toast.Style.Failure, title: "Choose files, not folders" });
        return;
      }
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Uploading ${plural(paths.length, "file")}`,
      });
      const uploaded: UploadedFile[] = [];
      try {
        const link = await uploadLink();
        for (const [i, path] of paths.entries()) {
          if (paths.length > 1) toast.message = `${i + 1} of ${paths.length}: ${basename(path)}`;
          uploaded.push(await uploadFile(link, path));
        }
        toast.style = Toast.Style.Success;
        toast.title = `Uploaded ${plural(uploaded.length, "file")}`;
        const until = fullDate(uploaded[0].expiresAt);
        toast.message = until
          ? `Give your AI tool the copied file ID. It works until ${until}.`
          : "Copied its place in your Corsair repo.";
        await Clipboard.copy(uploaded.map(handle).join("\n"));
        setValue("files", []);
      } catch (err) {
        toast.hide();
        // The files before the one that failed are uploaded, so only the rest are left to send again.
        if (uploaded.length) {
          await Clipboard.copy(uploaded.map(handle).join("\n"));
          setValue("files", paths.slice(uploaded.length));
        }
        await showError(
          err,
          uploaded.length ? `Uploaded ${uploaded.length} of ${paths.length}, then stopped` : "Upload failed",
        );
      }
    },
  });

  const initial = selected ?? [];
  // Files selected in Finder are picked for you once, when the command opens.
  useEffect(() => {
    if (initial.length) setValue("files", initial);
  }, [selected]);

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Upload to Corsair" icon={Icon.Upload} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {!isLoading && (
        <Form.FilePicker title="Files" allowMultipleSelection canChooseDirectories={false} {...itemProps.files} />
      )}
      <Form.Description
        title=""
        text={
          initial.length
            ? `Picked ${plural(initial.length, "file")} from Finder: ${initial.map((p) => basename(p)).join(", ")}`
            : "Select files in Finder before opening this command to have them picked for you."
        }
      />
      <Form.Description
        title=""
        text="Up to 25 MB each. Corsair holds a file for a day and copies its file ID, which you can give to any AI tool or app connected to Corsair."
      />
    </Form>
  );
}

export default withAccessToken(corsairAuth)(UploadFiles);
