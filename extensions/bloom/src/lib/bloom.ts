import { Color, Icon, Image } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

const RECORD_SEP = "\x1e";
const UNIT_SEP = "\x1f";
// Bloom.sdef defines a custom `activate` command (BlomActv) for windows/panes, which shadows
// AppleScript's built-in app `activate` (miscactv) inside `tell application "Bloom"`.
const ACTIVATE_BLOOM_APP = "«event miscactv»";

export type BloomLayoutId =
  | "single"
  | "l1r1"
  | "t1b1"
  | "l1m1r1"
  | "t1m1b1"
  | "h4x1"
  | "v4x1"
  | "l1r2"
  | "l2r1"
  | "t1b2"
  | "t2b1"
  | "g2x2";

export type BloomLayoutInfo = {
  id: BloomLayoutId;
  title: string;
  description: string;
  sectionCount: number;
  keywords: string[];
};

export const BLOOM_LAYOUTS: BloomLayoutInfo[] = [
  {
    id: "single",
    title: "Single",
    description: "One full-size panel",
    sectionCount: 1,
    keywords: ["1", "one", "full", "single"],
  },
  {
    id: "l1r1",
    title: "Left 1, Right 1",
    description: "Two vertical side-by-side panels",
    sectionCount: 2,
    keywords: ["2", "two", "dual", "split", "horizontal", "columns", "l1r1"],
  },
  {
    id: "t1b1",
    title: "Top 1, Bottom 1",
    description: "Two stacked horizontal panels",
    sectionCount: 2,
    keywords: ["2", "two", "dual", "split", "vertical", "rows", "t1b1"],
  },
  {
    id: "l1m1r1",
    title: "Left 1, Middle 1, Right 1",
    description: "Three side-by-side panels",
    sectionCount: 3,
    keywords: ["3", "three", "columns", "triple", "l1m1r1"],
  },
  {
    id: "t1m1b1",
    title: "Top 1, Middle 1, Bottom 1",
    description: "Three stacked panels",
    sectionCount: 3,
    keywords: ["3", "three", "rows", "triple", "t1m1b1"],
  },
  {
    id: "h4x1",
    title: "Horizontal 4x1",
    description: "Four side-by-side panels",
    sectionCount: 4,
    keywords: ["4", "four", "columns", "horizontal", "h4x1"],
  },
  {
    id: "v4x1",
    title: "Vertical 4x1",
    description: "Four stacked panels",
    sectionCount: 4,
    keywords: ["4", "four", "rows", "vertical", "v4x1"],
  },
  {
    id: "l1r2",
    title: "Left 1, Right 2",
    description: "One left panel, two stacked right panels",
    sectionCount: 3,
    keywords: ["3", "three", "left", "right", "l1r2"],
  },
  {
    id: "l2r1",
    title: "Left 2, Right 1",
    description: "Two stacked left panels, one right panel",
    sectionCount: 3,
    keywords: ["3", "three", "left", "right", "l2r1"],
  },
  {
    id: "t1b2",
    title: "Top 1, Bottom 2",
    description: "One top panel, two side-by-side bottom panels",
    sectionCount: 3,
    keywords: ["3", "three", "top", "bottom", "t1b2"],
  },
  {
    id: "t2b1",
    title: "Top 2, Bottom 1",
    description: "Two side-by-side top panels, one bottom panel",
    sectionCount: 3,
    keywords: ["3", "three", "top", "bottom", "t2b1"],
  },
  {
    id: "g2x2",
    title: "2x2 Grid",
    description: "Four panels in a 2x2 grid",
    sectionCount: 4,
    keywords: ["4", "four", "grid", "quad", "2x2", "g2x2"],
  },
];

export function getLayoutLabel(layoutId: string): string {
  const match = BLOOM_LAYOUTS.find((l) => l.id === layoutId);
  return match ? match.title : layoutId;
}

export function getLayoutIcon(layoutId: string, tintColor: Color.ColorLike = Color.SecondaryText): Image.ImageLike {
  const match = BLOOM_LAYOUTS.find((l) => l.id === layoutId);
  if (!match) return { source: Icon.AppWindowGrid2x2, tintColor };
  return { source: `layouts/${match.id}.svg`, tintColor };
}

export function getPaneCountIcon(paneCount: number, tintColor: Color.ColorLike = Color.SecondaryText): Image.ImageLike {
  const layoutId: BloomLayoutId =
    paneCount <= 1 ? "single" : paneCount === 2 ? "l1r1" : paneCount === 3 ? "l1m1r1" : "g2x2";
  return { source: `layouts/${layoutId}.svg`, tintColor };
}

export type BloomWorkspace = {
  name: string;
  layout: string;
};

export type BloomWindow = {
  windowIndex: number;
  id: number;
  name: string;
  rootPath: string;
  tabCount: number;
  paneCount: number;
};

export type BloomPane = {
  name: string;
  path: string;
  windowId: number;
  windowName: string;
  windowIndex: number;
  paneIndex: number;
};

export type OpenMode = "default" | "new-window" | "new-tab";

function parseRecords(raw: string): string[][] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  return trimmed
    .split(RECORD_SEP)
    .filter((rec) => rec.length > 0)
    .map((rec) => rec.split(UNIT_SEP));
}

export async function fetchWorkspaces(): Promise<BloomWorkspace[]> {
  const script = `
    set rs to character id 30
    set us to character id 31
    tell application "Bloom"
      set outList to {}
      set ws to workspaces
      repeat with w in ws
        try
          set wname to name of w as text
        on error
          set wname to ""
        end try
        try
          set wlayout to layout of w as text
        on error
          set wlayout to ""
        end try
        set end of outList to wname & us & wlayout
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  return parseRecords(result)
    .map(([name = "", layout = ""]) => ({
      name: name.trim(),
      layout: layout.trim(),
    }))
    .filter((w) => w.name.length > 0);
}

export async function openWorkspace(name: string, mode: OpenMode = "default"): Promise<void> {
  let actionLine: string;
  switch (mode) {
    case "new-window":
      actionLine = "make new window with workspace targetName";
      break;
    case "new-tab":
      actionLine = "make new tab with workspace targetName";
      break;
    default:
      actionLine = "open workspace targetName";
      break;
  }

  const script = `
    on run argv
      set targetName to item 1 of argv
      tell application "Bloom"
        ${actionLine}
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [name]);
}

export async function duplicateWorkspace(name: string, newName: string): Promise<void> {
  const script = `
    on run argv
      set sourceName to item 1 of argv
      set targetName to item 2 of argv
      tell application "Bloom"
        duplicate workspace sourceName with name targetName
      end tell
    end run
  `;
  await runAppleScript(script, [name, newName]);
}

export async function removeWorkspace(name: string): Promise<void> {
  const script = `
    on run argv
      set targetName to item 1 of argv
      tell application "Bloom"
        remove workspace targetName
      end tell
    end run
  `;
  await runAppleScript(script, [name]);
}

export async function fetchWindows(): Promise<BloomWindow[]> {
  const script = `
    if application "Bloom" is not running then return ""
    set rs to character id 30
    set us to character id 31
    tell application "Bloom"
      set outList to {}
      set wns to windows
      set winCount to count of wns
      repeat with i from 1 to winCount
        set w to window i
        try
          set wid to id of w as text
        on error
          set wid to (i as text)
        end try
        try
          set wname to name of w as text
        on error
          set wname to ""
        end try
        try
          set wpath to rootPath of w as text
        on error
          set wpath to ""
        end try
        try
          set ts to tabs of w
          set tcount to (count of ts) as text
        on error
          set tcount to "1"
        end try
        try
          set ps to panes of w
          set pcount to (count of ps) as text
        on error
          set pcount to "0"
        end try
        set end of outList to (i as text) & us & wid & us & wname & us & wpath & us & tcount & us & pcount
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  return parseRecords(result).map(([idx, wid, name = "", rootPath = "", tcount, pcount]) => ({
    windowIndex: parseInt(idx, 10) || 1,
    id: parseInt(wid, 10) || parseInt(idx, 10) || 1,
    name: name.trim(),
    rootPath: rootPath.trim(),
    tabCount: parseInt(tcount, 10) || 1,
    paneCount: parseInt(pcount, 10) || 0,
  }));
}

export async function activateWindow(windowIndex: number): Promise<void> {
  const script = `
    tell application "Bloom"
      tell window ${windowIndex} to activate
      ${ACTIVATE_BLOOM_APP}
    end tell
  `;
  await runAppleScript(script);
}

export async function adjustWindowLayout(windowIndex: number, layout: BloomLayoutId): Promise<void> {
  const script = `
    on run argv
      set targetLayout to item 1 of argv
      if application "Bloom" is not running then error "Bloom is not running."
      tell application "Bloom"
        set wns to windows
        if (count of wns) < ${windowIndex} then error "No Bloom window is open."
        tell window ${windowIndex} to adjust layout targetLayout
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [layout]);
}

export async function fetchPanes(): Promise<BloomPane[]> {
  const script = `
    if application "Bloom" is not running then return ""
    set rs to character id 30
    set us to character id 31
    tell application "Bloom"
      set outList to {}
      set wns to windows
      set winCount to count of wns
      repeat with i from 1 to winCount
        set w to window i
        try
          set wid to id of w as text
        on error
          set wid to (i as text)
        end try
        try
          set wname to name of w as text
        on error
          set wname to ""
        end try
        set ps to panes of w
        set paneCount to count of ps
        repeat with j from 1 to paneCount
          set p to pane j of w
          try
            set pname to name of p as text
          on error
            set pname to ""
          end try
          try
            set ppath to rootPath of p as text
          on error
            set ppath to ""
          end try
          set end of outList to (i as text) & us & wid & us & wname & us & (j as text) & us & pname & us & ppath
        end repeat
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  return parseRecords(result).map(([wIdx, wid, wname = "", pIdx, pname = "", ppath = ""]) => ({
    windowIndex: parseInt(wIdx, 10) || 1,
    windowId: parseInt(wid, 10) || parseInt(wIdx, 10) || 1,
    windowName: wname.trim(),
    paneIndex: parseInt(pIdx, 10) || 1,
    name: pname.trim(),
    path: ppath.trim(),
  }));
}

export async function activatePane(windowIndex: number, paneIndex: number): Promise<void> {
  const script = `
    tell application "Bloom"
      tell pane ${paneIndex} of window ${windowIndex} to activate
      ${ACTIVATE_BLOOM_APP}
    end tell
  `;
  await runAppleScript(script);
}

export async function setPaneDirectory(windowIndex: number, paneIndex: number, dirPath: string): Promise<void> {
  const script = `
    on run argv
      set targetDir to POSIX file (item 1 of argv)
      tell application "Bloom"
        set rootURL of pane ${paneIndex} of window ${windowIndex} to targetDir
        tell pane ${paneIndex} of window ${windowIndex} to activate
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [dirPath]);
}

export async function openDirectory(dirPath: string, mode: OpenMode = "default"): Promise<void> {
  let actionLine: string;
  switch (mode) {
    case "new-window":
      actionLine = "make new window with url targetPath";
      break;
    case "new-tab":
      actionLine = "make new tab with url targetPath";
      break;
    default:
      actionLine = "open URL targetPath";
      break;
  }

  const script = `
    on run argv
      set targetPath to item 1 of argv
      tell application "Bloom"
        ${actionLine}
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [dirPath]);
}

export async function revealFiles(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const script = `
    on run argv
      set fileList to {}
      repeat with p in argv
        set end of fileList to POSIX file (p as text)
      end repeat
      tell application "Bloom"
        reveal files fileList
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, paths);
}

export async function fetchSelectedFiles(): Promise<string[]> {
  const script = `
    if application "Bloom" is not running then return ""
    set rs to character id 30
    tell application "Bloom"
      set selFiles to selected files
      set outList to {}
      repeat with f in selFiles
        try
          set end of outList to POSIX path of f
        end try
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  const trimmed = result.trim();
  if (!trimmed) return [];
  return trimmed
    .split(RECORD_SEP)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}
