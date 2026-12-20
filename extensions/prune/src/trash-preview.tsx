import { Action, Alert, Icon, List, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import { FileResult, ReportList, formatBytes, runJSON, useReport, type FileEntry } from "./report";

type Row = FileEntry & { name: string };
type Plan = { name: string; token: string; items: Row[] };
type Outcome = { moved: number; skipped: number; failures: string[]; historySaved: boolean };
type ReviewProps = { path: string; app?: boolean; onMoved: () => void };

export function ReviewTrashAction({ path, app, onMoved }: ReviewProps) {
  return (
    <Action.Push
      title={app ? "Review Uninstall" : "Review Move to Trash"}
      icon={Icon.Trash}
      shortcut={app ? undefined : { modifiers: ["cmd", "shift"], key: "t" }}
      target={<TrashPreview path={path} app={app} onMoved={onMoved} />}
    />
  );
}

function TrashPreview({ path, app, onMoved }: ReviewProps) {
  const args = [app ? "uninstall" : "trash", "--path", path, "--json"];
  const { data, refresh, ...state } = useReport<Plan>(args);
  const { pop } = useNavigation();
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  async function move(plan: Plan) {
    if (working.current) return;
    working.current = true;
    try {
      const confirmed = await confirmAlert({
        title: `Move ${plan.name} to the Trash?`,
        message: app
          ? `This moves the app and ${plan.items.length - 1} related data items shown in the preview. App settings and data can be included. Data Raycast cannot read is not listed.`
          : `${path}
If this is a folder, everything inside moves with it.`,
        primaryAction: { title: "Move to Trash", style: Alert.ActionStyle.Destructive },
        dismissAction: { title: "Cancel" },
      });
      if (!confirmed) return;
      setBusy(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Moving reviewed items to Trash" });
      try {
        const result = await runJSON<Outcome>([...args, "--expect", plan.token, "--yes"], undefined, true);
        if (result.moved) onMoved();
        const message =
          result.failures[0] ??
          (!result.historySaved
            ? "Moved items are in Finder’s Trash, but cleanup history could not be saved."
            : undefined);
        toast.style = result.skipped || !result.historySaved ? Toast.Style.Failure : Toast.Style.Success;
        toast.title = result.skipped ? `${result.moved} moved, ${result.skipped} not moved` : "Moved to Trash";
        toast.message = message;
        if (result.moved) pop();
        else refresh();
      } catch (err) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could Not Confirm Move";
        toast.message = (err as Error).message;
        refresh();
      }
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <ReportList
      title={app ? "Review Uninstall" : "Review Move to Trash"}
      {...state}
      loading={state.loading || busy}
      empty="Nothing Eligible to Move"
    >
      {data && data.items.length > 0 && (
        <List.Section
          title={app ? "App and Matched Data" : "Selected Item"}
          subtitle={formatBytes(data.items.reduce((sum, row) => sum + row.bytes, 0))}
        >
          {data.items.map((item) => (
            <FileResult
              key={item.path}
              entry={item}
              name={item.name}
              subtitle={item.path}
              primaryReview
              review={
                !busy ? (
                  <Action
                    title={app ? "Move App and Data to Trash…" : "Move Selected Item to Trash…"}
                    icon={Icon.Trash}
                    style={Action.Style.Destructive}
                    onAction={() => move(data)}
                  />
                ) : undefined
              }
            />
          ))}
        </List.Section>
      )}
    </ReportList>
  );
}
