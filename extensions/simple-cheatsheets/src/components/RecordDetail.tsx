import { Detail, useNavigation } from "@raycast/api";
import { useState } from "react";
import type { Cheatsheet, CheatsheetDraft } from "../domain/types";
import { createMarkdownPreview } from "../domain/markdownPreview";
import { CheatsheetActions, type CheatsheetActionHandlers } from "./CheatsheetActions";
import { CheatsheetForm } from "./CheatsheetForm";
import { ExportView } from "./ExportView";
import { showSuccess } from "./notifications";

interface RecordDetailProps {
  record: Cheatsheet;
  onCreate: () => void;
  onLibraryChanged: (selectedId?: string) => Promise<void>;
  onDelete: (record: Cheatsheet) => Promise<void>;
}

export function RecordDetail({ record: initialRecord, onCreate, onLibraryChanged, onDelete }: RecordDetailProps) {
  const { push, pop } = useNavigation();
  const [record, setRecord] = useState(initialRecord);

  const handlers: CheatsheetActionHandlers = {
    onCreate,
    onEdit(current) {
      push(
        <CheatsheetForm
          mode="edit"
          record={current}
          onSaved={async (outcome) => {
            setRecord(outcome.record);
            await onLibraryChanged(outcome.record.id);
            pop();
            if (!outcome.unchanged) {
              await showSuccess("Changes saved", `“${outcome.record.title}” was updated.`);
            }
          }}
        />,
      );
    },
    onDuplicate(current) {
      const initialDraft: CheatsheetDraft = {
        title: current.title,
        description: current.description,
        category: current.category,
        markdown: current.markdown,
      };
      push(
        <CheatsheetForm
          mode="create"
          initialDraft={initialDraft}
          onSaved={async (outcome) => {
            await onLibraryChanged(outcome.record.id);
            pop();
            await showSuccess("Cheatsheet duplicated", `“${outcome.record.title}” is in your library.`);
          }}
        />,
      );
    },
    onExport(current) {
      push(<ExportView record={current} />);
    },
    onDelete,
  };

  return (
    <Detail
      navigationTitle={record.title}
      markdown={createMarkdownPreview(record.markdown).markdown}
      actions={<CheatsheetActions record={record} handlers={handlers} isDetail />}
    />
  );
}
