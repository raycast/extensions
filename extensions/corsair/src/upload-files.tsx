import { statSync } from "node:fs";
import { basename } from "node:path";

import {
  Action,
  ActionPanel,
  Clipboard,
  Form,
  Icon,
  Toast,
  getSelectedFinderItems,
  open,
  showToast,
} from "@raycast/api";
import { useForm, usePromise, withAccessToken } from "@raycast/utils";
import { useEffect } from "react";

import { hubLinks } from "./lib/apps";
import { uploadFiles } from "./lib/corsair";
import { plural, showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

type Values = { files: string[]; folder: string };

// Finder may not be frontmost; an empty picker is the fallback, not an error.
async function finderSelection(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((i) => i.path).filter((p) => statSync(p).isFile());
  } catch {
    return [];
  }
}

function UploadFiles() {
  const { data: selected, isLoading } = usePromise(finderSelection);
  const { handleSubmit, itemProps, setValue } = useForm<Values>({
    validation: {
      files: (v) => (v && v.length > 0 ? undefined : "Choose at least one file"),
      folder: (v) => (v && /(^|\/)\.\.(\/|$)/.test(v) ? "Use a folder name, without .." : undefined),
    },
    async onSubmit({ files, folder }) {
      const paths = files.filter((p) => statSync(p).isFile());
      if (paths.length === 0) {
        await showToast({ style: Toast.Style.Failure, title: "Choose files, not folders" });
        return;
      }
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Uploading ${plural(paths.length, "file")}`,
      });
      try {
        const saved = await uploadFiles(paths, folder.trim().replace(/^\/+|\/+$/g, "") || undefined);
        toast.style = Toast.Style.Success;
        toast.title = `Uploaded ${plural(saved.length, "file")} to Corsair Files`;
        toast.message = saved.map((f) => `${f.name} (${f.id})`).join(", ");
        toast.primaryAction = {
          title: saved.length > 1 ? "Copy File IDs" : "Copy File ID",
          onAction: () => Clipboard.copy(saved.map((f) => f.id).join("\n")),
        };
        toast.secondaryAction = { title: "Open Corsair", onAction: () => open(hubLinks.home) };
        setValue("files", []);
      } catch (err) {
        toast.hide();
        await showError(err, "Upload failed");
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
      <Form.TextField
        title="Folder"
        placeholder="Optional, like contracts/2026"
        info="Where the files go in Corsair Files. Leave empty for the top level."
        {...itemProps.folder}
      />
      <Form.Description
        title=""
        text={
          initial.length
            ? `Picked ${plural(initial.length, "file")} from Finder: ${initial.map((p) => basename(p)).join(", ")}`
            : "Select files in Finder before opening this command to have them picked for you."
        }
      />
    </Form>
  );
}

export default withAccessToken(corsairAuth)(UploadFiles);
