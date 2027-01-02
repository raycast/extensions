import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { createHash } from "crypto";
import { getIncludedGroupLibraries } from "./groupLibraries";
import type { LibraryRef } from "./library";
import type { RefData } from "./zoteroApi";

const KEY = "recent_papers_1";
const LIMIT = 12;

export type Paper = {
  library: number;
  libraryType: LibraryRef["type"];
  groupID?: number;
  key: string;
  pdf?: string;
  title: string;
};

export type Snapshot = { database: string; account: string; papers: Paper[] };

function databaseId() {
  const preferences = getPreferenceValues<Preferences>();
  if (!preferences.recent_papers || !preferences.zotero_path) return;
  return createHash("sha256").update(preferences.zotero_path).digest("hex");
}

function validKey(key: unknown): key is string {
  return typeof key === "string" && /^[A-Z0-9]{8}$/.test(key);
}

function displayTitle(value: unknown) {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || /^(?:file:|~?\/|[A-Za-z]:[\\/])/i.test(title)) return "Untitled";
  return title.slice(0, 200).trimEnd();
}

function validPaper(paper: Paper) {
  return (
    Number.isSafeInteger(paper?.library) &&
    paper.library > 0 &&
    (paper.libraryType === "user"
      ? paper.groupID === undefined
      : paper.libraryType === "group" && Number.isSafeInteger(paper.groupID) && paper.groupID > 0) &&
    validKey(paper.key) &&
    (paper.pdf === undefined || validKey(paper.pdf)) &&
    typeof paper.title === "string" &&
    paper.title === displayTitle(paper.title)
  );
}

export function paperId(paper: Paper) {
  return `${paper.library}:${paper.groupID ?? "user"}:${paper.key}`;
}

async function readSnapshot(): Promise<Snapshot | undefined> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return;
  const snapshot: Snapshot = JSON.parse(raw);

  const { papers, account } = snapshot;
  if (
    typeof account !== "string" ||
    !/^[a-f0-9]{64}$/.test(account) ||
    !Array.isArray(papers) ||
    papers.length > LIMIT ||
    !papers.every(validPaper) ||
    new Set(papers.map(paperId)).size !== papers.length
  ) {
    throw new Error("Invalid recent papers");
  }
  return snapshot;
}

export async function readRecentPapers() {
  const database = databaseId();
  if (!database) return;
  const snapshot = await readSnapshot();
  if (snapshot?.database !== database) return;
  const groups = await getIncludedGroupLibraries();
  return { ...snapshot, papers: snapshot.papers.filter((p) => p.libraryType === "user" || groups.includes(p.library)) };
}

export function clearRecentPapers() {
  return LocalStorage.removeItem(KEY);
}

// Search Database supplies the current library mapping. The widget never opens Zotero's database.
export function createRecorder(libraries: LibraryRef[], account?: string) {
  const source = databaseId();
  const matchesLibrary = (paper: Paper, groups: number[]) =>
    (paper.libraryType === "user" || groups.includes(paper.library)) &&
    libraries.some(
      (lib) => lib.id === paper.library && lib.type === paper.libraryType && lib.groupID === paper.groupID,
    );

  // Serialize opens and scope changes so quick successive actions keep their order.
  let pending = Promise.resolve();
  function update(item?: RefData, pdf = item?.attachment?.key) {
    pending = pending
      .then(async () => {
        if (!source || !account || source !== databaseId()) {
          if (!item && (await LocalStorage.getItem(KEY)) !== undefined) await clearRecentPapers();
          return;
        }
        const snapshot = await readSnapshot();
        if (!snapshot && !item) return;
        const groups = await getIncludedGroupLibraries();
        let papers =
          snapshot?.database === source && snapshot.account === account
            ? snapshot.papers.filter((paper) => matchesLibrary(paper, groups))
            : [];
        if (!item && papers.length && papers.length === snapshot.papers.length) return;
        if (item) {
          const { library, libraryType, groupID, key } = item;
          const paper: Paper = { library, libraryType, groupID, key, pdf, title: displayTitle(item.title) };
          if (!validPaper(paper) || !matchesLibrary(paper, groups)) return;
          papers = [paper, ...papers.filter((p) => paperId(p) !== paperId(paper))].slice(0, LIMIT);
        }
        if (papers.length) {
          await LocalStorage.setItem(KEY, JSON.stringify({ database: source, account, papers }));
        } else {
          await clearRecentPapers();
        }
      })
      .catch(() => console.warn("Could not update recent papers"));
    return pending;
  }
  return { account, record: update, prune: () => update() };
}
