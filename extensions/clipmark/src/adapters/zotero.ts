import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";

type Paper = { title: string; document: string; reader: boolean };
type RecordData = {
  key: string;
  data: { title?: string; itemType: string; contentType?: string; parentItem?: string };
  meta?: { creatorSummary?: string; parsedDate?: string };
};

// The library window title names the collection. Only the item pane or an actual reader can name a paper.
const selection = String.raw`
  let document = text(window, "AXDocument") || text(window, "AXURL");
  // A focused reader can expose its own attachment URL inside the main window.
  let focus = attribute(app, "AXFocusedUIElement");
  for (let i = 0; focus && i < 32; i++, focus = attribute(focus, "AXParent")) {
    if (text(focus, "AXRole") !== "AXWebArea") continue;
    const url = text(focus, "AXURL");
    if (url.startsWith("zotero://attachment/") || url.startsWith("zotero://open-pdf/")) {
      document = url;
      break;
    }
  }
  const caption = text(window, "AXTitle").replace(/ - Zotero$/, "");
  let reader = document === "chrome://zotero/content/reader.xhtml" || document === "resource://zotero/reader/reader.html";
  let library = false;
  const titles = new Set();
  const queue = [window];
  for (let count = 0; queue.length && count < 320; count++) {
    const node = queue.shift();
    const role = text(node, "AXRole");
    const id = text(node, "AXIdentifier") || text(node, "AXDOMIdentifier");
    if (id === "preview" || id === "next-preview") continue;
    if (id === "zotero-items-tree" || id === "zotero-item-pane" || role === "AXOutline" || role === "AXTable") library = true;
    if (role === "AXWebArea") {
      const url = text(node, "AXURL");
      if (url === "resource://zotero/reader/reader.html") reader = true;
      if (url && !url.startsWith("chrome://zotero/")) continue;
    }
    if (role === "AXTextField" || role === "AXTextArea") {
      if (["AXDescription", "AXTitle", "AXPlaceholderValue"].some(key =>
          /^(Title|Titel|标题|標題|Titre|Título|Titolo)$/i.test(text(node, key).trim()))) {
        const value = text(node, "AXValue").trim();
        if (value) titles.add(value);
      }
      continue;
    }
    if (["AXTable", "AXOutline", "AXList"].includes(role)) {
      const rows = attribute(node, "AXSelectedRows") || attribute(node, "AXSelectedChildren");
      if (rows && Number(rows.count) > 1) return null;
      continue;
    }
    if (["AXLink","AXButton","AXStaticText","AXRow","AXToolbar","AXMenu","AXImage"].includes(role)) continue;
    queue.push(...children(node));
  }
  // The library attachment preview uses the same web area as a full reader.
  if (titles.size > 1) return null;
  if (titles.size === 1) return { title: Array.from(titles)[0], document, reader: false };
  return { title: reader && !library ? caption : "", document, reader: reader && !library };
`;

function plainTitle(value: string) {
  return value
    .replace(/<\/?(?:i|b|sup|sub|em|strong)>/gi, "")
    .replace(/[\u200e\u200f\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");
}

function matchingTitle(item: RecordData, title: string, reader: boolean) {
  const { itemType, contentType, parentItem } = item.data;
  if (!item.data.title || parentItem || itemType === "note" || itemType === "annotation") return;
  if (itemType === "attachment" && contentType !== "application/pdf") return;
  const name = plainTitle(item.data.title);
  if (name === title) return name;
  if (!reader) return;
  // Zotero lets readers put the creator and year before or after the title.
  const creator = plainTitle(item.meta?.creatorSummary || "");
  const year = item.meta?.parsedDate?.slice(0, 4);
  const suffix = [creator, year].filter(Boolean).join(" - ");
  if (suffix && (title === name + " - " + suffix || title === suffix + " - " + name)) return name;
}

async function localList<T>(path: string, signal: AbortSignal): Promise<T[]> {
  const request = new URL("http://127.0.0.1:23119/api/" + path);
  request.searchParams.set("limit", "100");
  try {
    const response = await fetch(request, { redirect: "error", signal });
    if (response.status === 403)
      throw new LinkingError("In Zotero Settings > Advanced, allow other apps to communicate with Zotero.");
    if (!response.ok || response.headers.get("Zotero-API-Version") !== "3") throw new Error();
    const rows = await response.json();
    if (!Array.isArray(rows) || response.headers.get("Total-Results") !== String(rows.length))
      throw new LinkingError("Zotero returned incomplete results. Select a single paper with its title visible.");
    return rows;
  } catch (error) {
    if (error instanceof LinkingError) throw error;
    throw new LinkingError("Check that Zotero’s local API is available in Settings > Advanced.");
  }
}

async function findPaper(title: string, reader: boolean) {
  const signal = AbortSignal.timeout(4000);
  const groups = await localList<{ id: number }>("users/0/groups?include=", signal);
  const libraries = ["library"];
  for (const { id } of groups) {
    if (!Number.isSafeInteger(id) || id <= 0) throw new LinkingError("Zotero could not identify a group library.");
    libraries.push("groups/" + id);
  }
  // Ignore punctuation and creator abbreviations when searching. The final comparison uses the full title.
  const parts = title.split(" - ");
  if (reader && parts.length >= 3) {
    if (/^\d{4}$/.test(parts[1])) parts.splice(0, 2);
    else if (/^\d{4}$/.test(parts[parts.length - 1])) parts.splice(-2);
  }
  const terms = parts
    .join(" ")
    .match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, 8)
    .join(" ");
  if (!terms) return;
  const matchesFound = [];
  for (const library of libraries) {
    const path = library === "library" ? "users/0" : library;
    const items = await localList<RecordData>(path + "/items/top?q=" + encodeURIComponent(terms), signal);
    for (const item of items) {
      const matched = matchingTitle(item, title, reader);
      if (!matched) continue;
      if (!/^[A-Z0-9]{8}$/.test(item.key)) throw new LinkingError("Zotero returned an invalid item identifier.");
      const action = item.data.itemType === "attachment" ? "open-pdf" : "select";
      matchesFound.push({
        title: matched,
        url: `zotero://${action}/${library}/items/${item.key}`,
      });
    }
  }
  if (matchesFound.length > 1) throw new LinkingError("Multiple Zotero items match this title. Check for duplicates.");
  return matchesFound[0];
}

export async function zoteroLinks(): Promise<Link[]> {
  const current = () => readWindow<Paper>("org.zotero.zotero", selection);
  const paper = await current();
  const title = plainTitle(paper?.title || "");
  const direct = paper?.document.match(
    /^zotero:\/\/(select|open-pdf|attachment)\/((?:library|groups\/[1-9]\d*)\/items\/[A-Z0-9]{8})\/?(\?page=[1-9]\d*)?$/,
  );
  if (direct) {
    const url =
      direct[1] === "open-pdf" ? "zotero://open-pdf/" + direct[2] + (direct[3] || "") : "zotero://select/" + direct[2];
    return [{ kind: "item", app: "Zotero", title: title || "Zotero item", url }];
  }
  if (!paper || !title || title.length > 1000)
    throw new LinkingError("Select one paper in Zotero and show its title in the item pane.");
  const match = await findPaper(title, paper.reader);
  if (!match)
    throw new LinkingError("No matching Zotero paper or PDF was found. Show the full title in the item pane.");
  const after = await current();
  if (!after || after.title !== paper.title || after.reader !== paper.reader || after.document !== paper.document)
    throw new LinkingError("The Zotero selection changed. Please try again.");
  return [{ kind: "item", app: "Zotero", ...match }];
}
