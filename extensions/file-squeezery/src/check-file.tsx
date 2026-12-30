import { open } from "node:fs/promises";
import { Action, ActionPanel, Detail, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { type CheckResult, type Requirements, checkFile } from "./api";
import { HEADER_BYTES, detectFormat, pixelSize } from "./image";

const HEADINGS = { fits: "It Fits", does_not_fit: "It Does Not Fit", check_source: "Check the Official Form" };
const MARKS = { fits: "✅", does_not_fit: "❌", check_source: "⚠️" };

/** Reads only the start of the file here and sends just its size, format, and pixel dimensions. Never the name. */
export function CheckFile({ form }: { form: Requirements }) {
  const { push } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);
  const uploads = form.uploads.filter((u) => !u.taken_live);

  async function submit({ files, upload }: { files: string[]; upload: string }) {
    if (!files.length) {
      await showToast({ style: Toast.Style.Failure, title: "Choose a file first" });
      return;
    }
    setIsLoading(true);
    try {
      const handle = await open(files[0], "r");
      let size: number;
      let header: Buffer;
      try {
        size = (await handle.stat()).size;
        const buffer = Buffer.alloc(Math.min(size, HEADER_BYTES));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        header = buffer.subarray(0, bytesRead);
      } finally {
        await handle.close();
      }
      const result = await checkFile(form.id, upload, {
        size_kb: size / 1000,
        format: detectFormat(header),
        ...pixelSize(header),
      });
      push(<Result result={result} />);
    } catch (error) {
      await showFailureToast(error, { title: "Could not check the file" });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={form.name}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check File" icon={Icon.CheckCircle} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="upload" title="Upload">
        {uploads.map((u) => (
          <Form.Dropdown.Item key={u.name} value={u.name} title={u.name} />
        ))}
      </Form.Dropdown>
      <Form.FilePicker id="files" title="File" allowMultipleSelection={false} />
      <Form.Description text="Your file stays on this computer. Only its size, format, and pixel dimensions are sent." />
    </Form>
  );
}

function Result({ result: r }: { result: CheckResult }) {
  const markdown = [
    `# ${MARKS[r.result]} ${HEADINGS[r.result]}`,
    `**${r.form}, ${r.upload}:** ${r.rule}`,
    ...r.checks.map((c) => `${MARKS[c.result]} ${c.detail}`),
    "This does not check the picture itself: background, pose, lighting, or how old the photo is.",
    `*${r.source} Last checked ${r.last_checked}.*`,
  ].join("\n\n");
  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          {r.free_resizer && <Action.OpenInBrowser title="Resize in Browser" url={r.free_resizer} />}
          <Action.CopyToClipboard title="Copy Rule" content={r.rule} />
        </ActionPanel>
      }
    />
  );
}
