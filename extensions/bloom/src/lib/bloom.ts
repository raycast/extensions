import { Color, Icon, Image } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

const RECORD_SEP = "\x1e";
const UNIT_SEP = "\x1f";
// Bloom.sdef defines a custom `activate` command (BlomActv) for windows/panes, which shadows
// AppleScript's built-in app `activate` (miscactv) inside `tell application "Bloom"`.
const ACTIVATE_BLOOM_APP = "«event miscactv»";

const APPLESCRIPT_ESCAPE_HELPER = `
  on replaceText(theText, searchStr, replaceStr)
    set prevTIDs to AppleScript's text item delimiters
    set AppleScript's text item delimiters to searchStr
    set textItems to text items of theText
    set AppleScript's text item delimiters to replaceStr
    set outText to textItems as text
    set AppleScript's text item delimiters to prevTIDs
    return outText
  end replaceText

  on escapeField(v)
    set s to v as text
    set s to my replaceText(s, "%", "%25")
    set s to my replaceText(s, character id 30, "%1E")
    set s to my replaceText(s, character id 31, "%1F")
    set s to my replaceText(s, character id 10, "%0A")
    set s to my replaceText(s, character id 13, "%0D")
    return s
  end escapeField
`;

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

export type PaneGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
};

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

function distinctValues(values: number[], tolerance = 10): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const groups: number[] = [];
  for (const v of sorted) {
    if (groups.length === 0 || Math.abs(v - groups[groups.length - 1]) > tolerance) {
      groups.push(v);
    }
  }
  return groups;
}

// Bloom exposes pane frames in NSWindow coordinates (originY increases upward).
export function inferLayoutFromPanes(panes: PaneGeometry[]): BloomLayoutId | undefined {
  if (panes.length === 0) return undefined;
  if (panes.length === 1) return "single";

  const tolerance = 10;
  const xs = distinctValues(
    panes.map((p) => p.x),
    tolerance,
  );
  const ys = distinctValues(
    panes.map((p) => p.y),
    tolerance,
  );

  if (panes.length === 2) {
    if (ys.length >= 2 && xs.length === 1) return "t1b1";
    if (xs.length >= 2 && ys.length === 1) return "l1r1";
    return Math.abs(panes[0].y - panes[1].y) > Math.abs(panes[0].x - panes[1].x) ? "t1b1" : "l1r1";
  }

  if (panes.length === 3) {
    if (xs.length === 3 && ys.length === 1) return "l1m1r1";
    if (xs.length === 1 && ys.length === 3) return "t1m1b1";

    const byHeight = [...panes].sort((a, b) => b.height - a.height);
    if (byHeight[0].height > byHeight[1].height + tolerance) {
      return byHeight[0].x <= xs[0] + tolerance ? "l1r2" : "l2r1";
    }

    const byWidth = [...panes].sort((a, b) => b.width - a.width);
    if (byWidth[0].width > byWidth[1].width + tolerance) {
      return byWidth[0].y >= ys[ys.length - 1] - tolerance ? "t1b2" : "t2b1";
    }

    return xs.length >= ys.length ? "l1m1r1" : "t1m1b1";
  }

  if (panes.length === 4) {
    if (xs.length === 4 && ys.length === 1) return "h4x1";
    if (ys.length === 4 && xs.length === 1) return "v4x1";
    return "g2x2";
  }

  return "g2x2";
}

function parsePaneGeometries(raw: string): PaneGeometry[] {
  if (!raw) return [];
  const geometries: PaneGeometry[] = [];
  for (const part of raw.split(";")) {
    if (!part) continue;
    const [xStr, yStr, wStr, hStr] = part.split(",");
    const x = Number.parseFloat(xStr);
    const y = Number.parseFloat(yStr);
    const width = Number.parseFloat(wStr);
    const height = Number.parseFloat(hStr);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(width) && Number.isFinite(height)) {
      geometries.push({ x, y, width, height });
    }
  }
  return geometries;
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
  layout?: BloomLayoutId;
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

function unescapeField(value: string): string {
  return value.replace(/%(1E|1F|0A|0D|25)/g, (_, code: string) => {
    switch (code) {
      case "1E":
        return RECORD_SEP;
      case "1F":
        return UNIT_SEP;
      case "0A":
        return "\n";
      case "0D":
        return "\r";
      default:
        return "%";
    }
  });
}

function parseRecords(raw: string): string[][] {
  const cleaned = raw.replace(/\r?\n$/, "");
  if (!cleaned) return [];
  return cleaned
    .split(RECORD_SEP)
    .filter((rec) => rec.length > 0)
    .map((rec) => rec.split(UNIT_SEP).map(unescapeField));
}

export async function fetchWorkspaces(): Promise<BloomWorkspace[]> {
  const script = `
    ${APPLESCRIPT_ESCAPE_HELPER}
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
        set end of outList to (my escapeField(wname)) & us & (my escapeField(wlayout))
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  return parseRecords(result)
    .map(([name = "", layout = ""]) => ({
      name,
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
    ${APPLESCRIPT_ESCAPE_HELPER}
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
        set pgeom to ""
        try
          set ps to panes of w
          set pcountNum to count of ps
          set pcount to pcountNum as text
          set geomList to {}
          repeat with j from 1 to pcountNum
            set p to pane j of w
            try
              set px to originX of p as text
              set py to originY of p as text
              set pw to width of p as text
              set ph to height of p as text
              set end of geomList to px & "," & py & "," & pw & "," & ph
            end try
          end repeat
          set prevTIDs to AppleScript's text item delimiters
          set AppleScript's text item delimiters to ";"
          set pgeom to geomList as text
          set AppleScript's text item delimiters to prevTIDs
        on error
          set pcount to "0"
        end try
        set end of outList to (i as text) & us & wid & us & (my escapeField(wname)) & us & (my escapeField(wpath)) & us & tcount & us & pcount & us & pgeom
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  return parseRecords(result).map(([idx, wid, name = "", rootPath = "", tcount, pcount, pgeom = ""]) => {
    const paneCount = parseInt(pcount, 10) || 0;
    const geometries = parsePaneGeometries(pgeom);
    const layout = geometries.length === paneCount ? inferLayoutFromPanes(geometries) : undefined;
    return {
      windowIndex: parseInt(idx, 10) || 1,
      id: parseInt(wid, 10) || parseInt(idx, 10) || 1,
      name,
      rootPath,
      tabCount: parseInt(tcount, 10) || 1,
      paneCount,
      layout,
    };
  });
}

export async function activateWindow(windowId: number): Promise<void> {
  const script = `
    on run argv
      set targetWindowId to (item 1 of argv) as integer
      tell application "Bloom"
        tell window id targetWindowId to activate
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [String(windowId)]);
}

export async function adjustWindowLayout(windowId: number, layout: BloomLayoutId): Promise<void> {
  const script = `
    on run argv
      set targetWindowId to (item 1 of argv) as integer
      set targetLayout to item 2 of argv
      if application "Bloom" is not running then error "Bloom is not running."
      tell application "Bloom"
        set wns to windows
        if (count of wns) = 0 then error "No Bloom window is open."
        tell window id targetWindowId to adjust layout targetLayout
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [String(windowId), layout]);
}

export async function adjustFrontmostWindowLayout(layout: BloomLayoutId): Promise<void> {
  const script = `
    on run argv
      set targetLayout to item 1 of argv
      if application "Bloom" is not running then error "Bloom is not running."
      tell application "Bloom"
        set wns to windows
        if (count of wns) = 0 then error "No Bloom window is open."
        tell window 1 to adjust layout targetLayout
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [layout]);
}

export async function fetchPanes(): Promise<BloomPane[]> {
  const script = `
    ${APPLESCRIPT_ESCAPE_HELPER}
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
          set end of outList to (i as text) & us & wid & us & (my escapeField(wname)) & us & (j as text) & us & (my escapeField(pname)) & us & (my escapeField(ppath))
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
    windowName: wname,
    paneIndex: parseInt(pIdx, 10) || 1,
    name: pname,
    path: ppath,
  }));
}

export async function activatePane(windowId: number, paneIndex: number): Promise<void> {
  const script = `
    on run argv
      set targetWindowId to (item 1 of argv) as integer
      set targetPaneIndex to (item 2 of argv) as integer
      tell application "Bloom"
        tell pane targetPaneIndex of window id targetWindowId to activate
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [String(windowId), String(paneIndex)]);
}

export async function setPaneDirectory(windowId: number, paneIndex: number, dirPath: string): Promise<void> {
  const script = `
    on run argv
      set targetWindowId to (item 1 of argv) as integer
      set targetPaneIndex to (item 2 of argv) as integer
      set targetDir to POSIX file (item 3 of argv)
      tell application "Bloom"
        set rootURL of pane targetPaneIndex of window id targetWindowId to targetDir
        tell pane targetPaneIndex of window id targetWindowId to activate
        ${ACTIVATE_BLOOM_APP}
      end tell
    end run
  `;
  await runAppleScript(script, [String(windowId), String(paneIndex), dirPath]);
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
    ${APPLESCRIPT_ESCAPE_HELPER}
    if application "Bloom" is not running then return ""
    set rs to character id 30
    tell application "Bloom"
      set selFiles to selected files
      set outList to {}
      repeat with f in selFiles
        try
          set end of outList to my escapeField(POSIX path of f)
        end try
      end repeat
      set AppleScript's text item delimiters to rs
      return outList as text
    end tell
  `;

  const result = await runAppleScript(script);
  const cleaned = result.replace(/\r?\n$/, "");
  if (!cleaned) return [];
  return cleaned
    .split(RECORD_SEP)
    .filter((p) => p.length > 0)
    .map(unescapeField);
}
