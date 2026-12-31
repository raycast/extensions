import { Action, ActionPanel, Alert, Form, Icon, confirmAlert, useNavigation } from "@raycast/api";
import { useState } from "react";
import type { Cheatsheet } from "../domain/types";
import { buildExportFilename } from "../domain/exportFilename";
import {
  ExportTargetExistsError,
  overwriteMarkdownExport,
  prepareExportTarget,
  writeMarkdownExport,
} from "../storage/exportFile";
import { showFailure, showSuccess } from "./notifications";

interface ExportValues {
  directory: string[];
  filename: string;
}

interface ExportViewProps {
  record: Cheatsheet;
}

export function ExportView({ record }: ExportViewProps) {
  const { pop } = useNavigation();
  const [directory, setDirectory] = useState<string[]>([]);
  const [filename, setFilename] = useState(buildExportFilename(record.title));
  const [directoryError, setDirectoryError] = useState<string>();
  const [filenameError, setFilenameError] = useState<string>();
  const [isExporting, setIsExporting] = useState(false);

  async function handleSubmit(values: ExportValues): Promise<boolean> {
    if (isExporting) {
      return false;
    }

    setDirectoryError(undefined);
    setFilenameError(undefined);

    const directoryPath = values.directory[0] ?? "";
    if (!directoryPath) {
      setDirectoryError("Choose a destination folder.");
      return false;
    }
    if (!values.filename.trim()) {
      setFilenameError("Enter a file name.");
      return false;
    }

    const target = await prepareExportTarget(directoryPath, values.filename);
    if (!target.ok) {
      if (target.error === "Choose a destination folder.") {
        setDirectoryError(target.error);
      } else if (target.error.includes("file name")) {
        setFilenameError(target.error);
      } else {
        await showFailure("Could not export Markdown", target.error);
      }
      return false;
    }

    setIsExporting(true);
    try {
      try {
        await writeMarkdownExport(target, record.markdown);
      } catch (error) {
        if (!(error instanceof ExportTargetExistsError)) {
          throw error;
        }

        const overwrite = await confirmAlert({
          title: `Replace “${target.filename}”?`,
          message: `A file already exists at:\n${target.path}\n\nReplacing it cannot be undone.`,
          primaryAction: { title: "Replace File", style: Alert.ActionStyle.Destructive },
          dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
        });
        if (!overwrite) {
          return false;
        }
        await overwriteMarkdownExport(target, record.markdown);
      }

      await showSuccess("Markdown exported", target.path);
      pop();
      return true;
    } catch (error) {
      await showFailure("Could not export Markdown", error);
      return false;
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <Form
      navigationTitle={`Export “${record.title}”`}
      isLoading={isExporting}
      actions={
        <ActionPanel>
          <Action.SubmitForm<ExportValues> title="Export Markdown" icon={Icon.Download} onSubmit={handleSubmit} />
          <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Export original"
        text="The exported file contains the complete Markdown unchanged. No title, description, category or extra front matter are added."
      />
      <Form.FilePicker
        id="directory"
        title="Folder"
        info="Choose the folder where the Markdown file will be written."
        canChooseFiles={false}
        canChooseDirectories
        allowMultipleSelection={false}
        value={directory}
        error={directoryError}
        onChange={(value) => {
          setDirectory(value);
          if (directoryError) {
            setDirectoryError(undefined);
          }
        }}
      />
      <Form.TextField
        id="filename"
        title="File Name"
        placeholder="cheatsheet.md"
        info="Use a name ending in .md. The file name never changes the cheatsheet title."
        value={filename}
        error={filenameError}
        onChange={(value) => {
          setFilename(value);
          if (filenameError) {
            setFilenameError(undefined);
          }
        }}
      />
    </Form>
  );
}
