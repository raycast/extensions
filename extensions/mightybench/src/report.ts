import { Clipboard, open, showInFinder, showToast, Toast } from "@raycast/api";
import {
  describeFiles,
  isNotActivated,
  MBTool,
  NotInstalledError,
  openInMightyBench,
  runTool,
  WEBSITE,
} from "./mightybench";

/** Runs a tool and says what happened in a toast: the saved files, or the text, which is copied. */
export async function runAndReport(tool: Pick<MBTool, "name" | "title">, input: { files?: string[]; text?: string }) {
  const what = input.files ? describeFiles(input.files) : "the copied text";
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `${tool.title}…`,
    message: `Working on ${what} on your Mac`,
  });
  try {
    const result = await runTool(tool.name, input);
    const outputs = result.outputs ?? [];
    const failures = result.failures ?? [];
    if (outputs.length === 0 && result.text !== undefined) {
      await Clipboard.copy(result.text);
      toast.style = Toast.Style.Success;
      toast.title = "Copied the result";
      toast.message = result.summary;
      return;
    }
    toast.style = failures.length > 0 && outputs.length === 0 ? Toast.Style.Failure : Toast.Style.Success;
    toast.title = result.summary ?? `${tool.title} finished`;
    toast.message = failures.length ? `${failures.length} didn't work: ${failures[0].reason}` : undefined;
    const first = outputs[0]?.path;
    if (first) {
      toast.primaryAction = {
        title: "Show in Finder",
        shortcut: { modifiers: ["cmd"], key: "f" },
        onAction: () => showInFinder(first),
      };
      toast.secondaryAction = {
        title: "Open",
        shortcut: { modifiers: ["cmd"], key: "o" },
        onAction: () => open(first),
      };
    }
  } catch (error) {
    reportFailure(toast, tool.title, error);
  }
}

/** Turns an error into the failure toast, with a way forward when MightyBench is missing or not activated. */
export function reportFailure(toast: Toast, title: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  toast.style = Toast.Style.Failure;
  toast.title = `${title} didn't finish`;
  toast.message = message;
  if (error instanceof NotInstalledError) {
    toast.primaryAction = { title: "Get MightyBench", onAction: () => open(WEBSITE) };
  } else if (isNotActivated(message)) {
    toast.primaryAction = { title: "Open MightyBench", onAction: () => openInMightyBench([]) };
  }
}
