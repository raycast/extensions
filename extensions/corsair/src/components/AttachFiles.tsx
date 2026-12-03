import { basename } from "node:path";

import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useEffect } from "react";

import { attachmentProblem, MAX_ATTACHMENTS, uploadAttachment, type Attachment } from "../lib/assistant";
import { finderSelection } from "../lib/finder";
import { plural, showError } from "../lib/format";

/** Picks files for the next question and uploads them, so a file Corsair can't take fails here, not on send. */
export function AttachFiles(props: { attached: number; onAttach: (files: Attachment[]) => void }) {
  const { pop } = useNavigation();
  const room = MAX_ATTACHMENTS - props.attached;
  const { data: selected, isLoading } = usePromise(finderSelection);
  const { handleSubmit, itemProps, setValue } = useForm<{ files: string[] }>({
    validation: {
      files: (v) => {
        if (!v?.length) return "Choose at least one file";
        if (v.length > room)
          return `A question can carry ${plural(MAX_ATTACHMENTS, "file")}; ${plural(room, "more fits", "more fit")}`;
      },
    },
    async onSubmit({ files }) {
      for (const path of files) {
        const problem = await attachmentProblem(path);
        if (problem) {
          await showToast({ style: Toast.Style.Failure, title: "Can't attach that file", message: problem });
          return;
        }
      }
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Attaching ${plural(files.length, "file")}`,
      });
      // Each file joins the question as soon as it uploads and leaves the form, so trying again sends only the rest.
      let attached = 0;
      try {
        for (const path of files) {
          toast.message = basename(path);
          props.onAttach([await uploadAttachment(path)]);
          attached++;
          setValue("files", files.slice(attached));
        }
        toast.style = Toast.Style.Success;
        toast.title = `Attached ${plural(attached, "file")}`;
        toast.message = "They go with your next question.";
        pop();
      } catch (err) {
        toast.hide();
        const failed = basename(files[attached]);
        await showError(
          err,
          attached ? `Attached ${plural(attached, "file")}, not ${failed}` : `Couldn't attach ${failed}`,
        );
      }
    },
  });

  // Files selected in Finder are picked for you once, when the form opens.
  useEffect(() => {
    if (selected?.length) setValue("files", selected.slice(0, Math.max(room, 0)));
  }, [selected]);

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Attach to Question" icon={Icon.Paperclip} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {!isLoading && (
        <Form.FilePicker title="Files" allowMultipleSelection canChooseDirectories={false} {...itemProps.files} />
      )}
      <Form.Description
        title=""
        text={`Images, PDFs and text files, up to 25 MB each and ${plural(MAX_ATTACHMENTS, "file")} a question.`}
      />
    </Form>
  );
}
