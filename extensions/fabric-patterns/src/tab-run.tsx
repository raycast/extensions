import { Action, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ReactElement } from "react";
import type { Resolved } from "../lib/input";
import { type BrowserTab, chooseTab, readTab } from "../lib/tab";
import { ConfigureRun } from "./configure";
import { errorText } from "./deliver";
import { raycastReaders, tabReaders } from "./input-source";
import { modelPinFor } from "./storage";
import { TabPicker } from "./tab-picker";

/**
 * Run on Current Tab (ISC-122), shared by Run Fabric Pattern and Manage Fabric. An explicit action,
 * so ↵'s input order never changes. The captured page opens in Configure Run, where the payload and
 * its source show before anything is sent. A failed read stops; it never falls back to the clipboard.
 */
export async function runOnCurrentTab(pattern: string, push: (el: ReactElement) => void, onRun: () => void) {
  const open = async (tab: BrowserTab) => {
    let got: Resolved;
    let pinned: Awaited<ReturnType<typeof modelPinFor>>;
    try {
      // Independent reads, so together; only the tab's can fail the action.
      const [read, app, pin] = await Promise.all([
        readTab(tabReaders, tab),
        raycastReaders.frontmostApp().catch(() => undefined),
        modelPinFor(pattern),
      ]);
      got = { ...read, app };
      pinned = pin;
    } catch (err) {
      return showFailureToast(err, { title: "Couldn't read the tab", message: errorText(err) });
    }
    push(<ConfigureRun pattern={pattern} pinned={pinned} resolved={got} onRun={onRun} />);
  };
  let choice: ReturnType<typeof chooseTab>;
  try {
    choice = chooseTab(await tabReaders.tabs());
  } catch (err) {
    return showFailureToast(err, { title: "Couldn't reach the browser", message: errorText(err) });
  }
  if (choice.kind === "none")
    return showToast({
      style: Toast.Style.Failure,
      title: "No browser tabs open",
      message: "Open the page, then try again.",
    });
  if (choice.kind === "one") return open(choice.tab);
  push(<TabPicker tabs={choice.tabs} onPick={open} />);
}

/** The Run on Current Tab action (⌘T), the same in Run Fabric Pattern and Manage Fabric. */
export const runOnTabAction = (pattern: string, push: (el: ReactElement) => void, onRun: () => void) => (
  <Action
    key="tab"
    title="Run on Current Tab"
    icon={Icon.Globe}
    shortcut={{ modifiers: ["cmd"], key: "t" }}
    onAction={() => runOnCurrentTab(pattern, push, onRun)}
  />
);
