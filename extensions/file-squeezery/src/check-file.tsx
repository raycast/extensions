import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Action, ActionPanel, Detail, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { type CheckResult, type Requirements, checkFile } from "./api";
import { pixelSize } from "./image";

const HEADINGS = { fits: "It Fits", does_not_fit: "It Does Not Fit", check_source: "Check the Official Form" };
const MARKS = { fits: "✅", does_not_fit: "❌", check_source: "⚠️" };

/** Reads the file here and sends only its size, format, and pixel dimensions. */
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
      const bytes = await readFile(files[0]);
      const result = await checkFile(form.id, upload, {
        size_kb: Math.round(bytes.length / 10) / 100,
        format: extname(files[0]).slice(1) || undefined,
        ...pixelSize(bytes),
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
