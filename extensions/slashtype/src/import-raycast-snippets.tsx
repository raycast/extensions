import { Action, ActionPanel, Detail, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
import {
  currentKey,
  DESKTOP_DOWNLOAD,
  DESKTOP_DOWNLOAD_TITLE,
  INSTALL_COMMAND,
  IS_WINDOWS,
  LIBRARY_PAGE,
  MAC_DOWNLOAD,
  PLAN_PAGE,
  slashtype,
  WINDOWS_DOWNLOAD,
  type ImportResult,
} from "./api";
import { Connect, ExportActions } from "./connect";

const MAX_BYTES = 1_000_000;

type Values = { file: string[]; slash: boolean };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function report(result: ImportResult): string {
  const lines = [`# ${plural(result.added, "snippet", "snippets")} added to your library`, ""];
  if (result.existing)
    lines.push(
      `- ${plural(result.existing, "keyword was", "keywords were")} already in your library and left as they are.`,
    );
  if (result.leftOut)
    lines.push(
      `- **${plural(result.leftOut, "snippet did", "snippets did")} not fit in the free library** (20 snippets on 1 computer). The Personal library holds all of them, unlimited, on up to 5 computers (Mac or Windows), for $39 once or $24 a year: choose **Get the Personal Library** below, then import this file again. Keywords already in your library stay as they are.`,
    );
  if (result.noKeyword)
    lines.push(
      `- ${plural(result.noKeyword, "snippet has", "snippets have")} no keyword, so Slashtype cannot type ${result.noKeyword === 1 ? "it" : "them"}.`,
    );
  if (result.duplicates)
    lines.push(
      `- ${plural(result.duplicates, "keyword appears", "keywords appear")} twice in the file; the first was kept.`,
    );
  if (result.invalid)
    lines.push(
      `- ${plural(result.invalid, "entry", "entries")} could not be a snippet (a keyword with a space, no text, or too long).`,
    );
  if (result.placeholders)
    lines.push(
      `- ${plural(result.placeholders, "snippet holds", "snippets hold")} a Raycast placeholder Slashtype does not fill (such as {argument} or {selection}), which types as plain text. {clipboard}, {cursor}, {date}, {time}, {datetime}, {day} and {uuid} keep working.`,
    );
  lines.push("", "## Type them in every app", "");
  if (IS_WINDOWS) {
    lines.push(`Install Slashtype on each Windows PC: [download Slashtype for Windows](${WINDOWS_DOWNLOAD}).`);
  } else {
    lines.push(
      `Install Slashtype on each Mac: [download it](${MAC_DOWNLOAD}) (notarized by Apple), or run this once in Terminal. Then allow Slashtype under System Settings > Privacy & Security > Accessibility:`,
      "",
      "```",
      INSTALL_COMMAND,
      "```",
    );
  }
  lines.push(
    "",
    "To keep one keyword from expanding twice, remove the keywords of the snippets you moved from Raycast's own snippets.",
  );
  return lines.join("\n");
}

function Result({ result }: { result: ImportResult }) {
  return (
    <Detail
      markdown={report(result)}
      actions={
        <ActionPanel>
          {result.leftOut > 0 && (
            <Action.OpenInBrowser title="Get the Personal Library" icon={Icon.Star} url={PLAN_PAGE} />
          )}
          <Action.OpenInBrowser title={DESKTOP_DOWNLOAD_TITLE} icon={Icon.Download} url={DESKTOP_DOWNLOAD} />
          {!IS_WINDOWS && <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_COMMAND} />}
          <Action.OpenInBrowser title="Open Library" url={LIBRARY_PAGE} />
        </ActionPanel>
      }
    />
  );
}

function ImportForm(props: { onImported?: () => void }) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<Values>({
    async onSubmit(values) {
      const path = values.file[0];
      const toast = await showToast({ style: Toast.Style.Animated, title: "Importing snippets" });
      try {
        const size = (await stat(path)).size;
        if (size > MAX_BYTES) throw new Error("This file is larger than an import takes (1 MB).");
        const content = (await readFile(path)).toString("base64");
        const result = await slashtype<ImportResult>("/api/v1/import", {
          method: "POST",
          body: { fileName: basename(path), content, slash: values.slash },
        });
        toast.style = Toast.Style.Success;
        toast.title = `Added ${plural(result.added, "snippet", "snippets")}`;
        props.onImported?.();
        push(<Result result={result} />);
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Nothing was imported";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
    initialValues: { file: [], slash: false },
    validation: {
      file: (value) => (value && value.length > 0 ? undefined : "Choose the file Export Snippets saved"),
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Import Snippets" icon={Icon.Download} onSubmit={handleSubmit} />
          <ExportActions />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          IS_WINDOWS
            ? "Run Export Snippets in Raycast and save the file. Then choose it here and submit. Keywords already in your library are skipped."
            : "First choose Export Snippets from Raycast in Actions and save the file. Then open this command again, choose that file and submit. Keywords already in your library are skipped."
        }
      />
      <Form.FilePicker
        title="Snippets File"
        allowMultipleSelection={false}
        canChooseDirectories={false}
        {...itemProps.file}
      />
      <Form.Checkbox
        title="Keywords"
        label="Put / in front of keywords that start with a letter or number"
        info="Slashtype types a snippet as soon as its keyword is complete, so a plain addr would also expand at the start of address. With this on, addr becomes /addr."
        {...itemProps.slash}
      />
    </Form>
  );
}

export default function Command(props: { onImported?: () => void }) {
  const { data: key, isLoading, revalidate } = usePromise(currentKey, []);
  if (isLoading) return <Form isLoading />;
  if (!key) return <Connect importing onConnected={revalidate} />;
  return <ImportForm {...props} />;
}
