import { showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { activateSpace } from "./activate-space";
import { readSidebar } from "./appearance";
import { listSpaces, runAsk } from "./ask-cli";
import { groupTabs, reconcileTabs, Tab } from "./tab-groups";

const run = promisify(execFile);

export async function loadTabs(allSpaces = false) {
  const spaces = await listSpaces();
  const current = spaces.find(space => space.current);
  if (!current) throw new Error("Open a space in Ask and refresh.");
  const [response, sidebar] = await Promise.all([runAsk("tabs"), readSidebar()]);
  const live = response.result?.tabs;
  if (!Array.isArray(live)) throw new Error("Couldn’t read live Ask tabs.");
  const targets = allSpaces ? [current, ...spaces.filter(space => !space.current)] : [current];
  const results = targets.map(space => {
    const { tabs, active } = reconcileTabs(sidebar, space.id, space.tabs, live);
    const { sections } = groupTabs({ ...sidebar, tabs }, space.id);
    return { name: space.name, space: space.id, sections, active, tabs };
  });
  return results;
}

export async function focusTab(tab: Tab) {
  try {
    await activateSpace(tab.space);
    let [state] = await loadTabs();
    const find = () => state.tabs.find(t => tab.liveId ? t.liveId === tab.liveId : t.id === tab.id);
    if (state.space !== tab.space || !find()) throw new Error("Tab no longer available. Refresh the list.");
    // Ask's numbered shortcuts follow the tab strip, which can differ from
    // sidebar order. Verify the selection before trying Next Tab.
    const slot = state.tabs.indexOf(find()!);
    const keys = [18, 19, 20, 21, 23, 22, 26, 28];
    const limit = state.tabs.length + 1;
    for (let step = 0; step < limit; step++) {
      const target = find();
      if (state.space !== tab.space || !target) break;
      if (target.id === state.active) return;
      const key = step === 0 && slot < keys.length ? keys[slot] : 30;
      await run("/usr/bin/osascript", ["-e", `
        tell application "System Events"
          if not (frontmost of first application process whose bundle identifier is "dev.ask.browser") then error "Ask lost focus."
          key code ${key} using ${key === 30 ? "{command down, shift down}" : "command down"}
        end tell`]);
      await new Promise(resolve => setTimeout(resolve, 160));
      [state] = await loadTabs();
    }
    if (state.space !== tab.space || !find() || find()?.id !== state.active) {
      await showHUD("Couldn’t focus this tab in the front Ask window.");
    }
  } catch (error) {
    await showHUD(/assistive|authorized|keystrokes/i.test(String(error))
      ? "Allow Raycast Accessibility and Automation access"
      : error instanceof Error ? error.message : "Couldn’t focus tab");
  }
}
