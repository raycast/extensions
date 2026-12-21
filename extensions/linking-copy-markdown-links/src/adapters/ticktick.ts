import { getSelectedText } from "@raycast/api";
import { Link, LinkingError } from "../link";
import { readWindow } from "./accessibility";
import { runOSA } from "./automation";

type WindowItem = { title: string; url: string; taskTitle?: string; id?: string; ambiguous?: boolean };
type Target = { id: string; projectId?: string; url?: string };
type Service = Preferences["tickTickLinkFormat"];

// Inspect only the title controls in the detail pane and selected rows. Task bodies and
// unrelated list entries can contain links to entirely different tasks.
export async function tickTickWindow(bundle: string) {
  const current = await readWindow<WindowItem>(
    bundle,
    String.raw`const queue = [window];
     const selected = new Map();
     const details = new Set();
     for (let count = 0; queue.length && count < 100; count++) {
       const node = queue.shift();
       const role = text(node, "AXRole");
       if (role === "AXOutline" || role === "AXTable") {
         const rows = attribute(node, "AXSelectedRows");
         for (let i = 0; rows && i < Math.min(Number(rows.count), 2); i++) {
           for (const cell of children(rows.objectAtIndex(i))) {
             for (const field of children(cell)) {
               const match = text(field, "AXIdentifier").match(/^(?:task|note)-list-title-([\da-f]{24})$/i);
               if (!match) continue;
               if (Number(rows.count) > 1) return { ambiguous: true };
               selected.set(match[1], text(field, "AXValue").trim());
             }
           }
         }
         if (role === "AXTable") {
           const rows = attribute(node, "AXRows");
           for (let i = 0; rows && i < Math.min(Number(rows.count), 6); i++) {
             queue.push(rows.objectAtIndex(i));
           }
         }
       } else if (role === "AXTextArea" || role === "AXTextField") {
         if (/^(?:task|note)-detail-title$/.test(text(node, "AXIdentifier"))) {
           const value = text(node, "AXValue").trim();
           if (value) details.add(value);
         }
       } else if (["AXWindow", "AXGroup", "AXSplitGroup", "AXScrollArea", "AXRow", "AXCell"].includes(role)) {
         queue.push(...children(node));
       }
     }
     if (selected.size > 1 || details.size > 1) return { ambiguous: true };
     const id = Array.from(selected.keys())[0];
     return {
       title: text(window, "AXTitle"),
       url: text(window, "AXDocument") || text(window, "AXURL"),
       id,
       taskTitle: Array.from(details)[0] || selected.get(id) || ""
     };`,
  );
  if (current?.ambiguous) throw new LinkingError("Select just one TickTick task or note.");
  return current;
}

export function tickTickTarget(url?: URL): Target | undefined {
  if (!url) return;
  const app = url.protocol === "ticktick:" || url.protocol === "dida:";
  if (app && /^widget\.view\.task\.in\.(smart)?project$/.test(url.hostname)) {
    const match = url.pathname.match(/^\/([\w-]+)\/([\da-f]{24})\/?$/i);
    if (!match) return;
    const projectId = url.hostname.endsWith(".project") ? match[1] : undefined;
    return { id: match[2], projectId, url: url.protocol + "//" + url.hostname + url.pathname };
  }
  const domain = url.hostname.replace(/^www\./, "");
  const web = url.protocol === "https:" && (domain === "dida365.com" || domain === "ticktick.com");
  if (!web && !(app && !url.hostname)) return;
  if (!/^\/webapp\/?$/.test(url.pathname)) return;
  const match = url.hash.match(/^#([pqt])\/([\w-]+)\/(?:tasks|notes)\/([\da-f]{24})(?=\/?(?:\?|$))/i);
  if (!match) return;
  const service = web ? domain : url.protocol === "dida:" ? "dida365.com" : "ticktick.com";
  return {
    id: match[3],
    projectId: match[1] === "p" ? match[2] : undefined,
    url: "https://" + service + "/webapp/" + match[0],
  };
}

export function tickTickItem(title: string, target: Target, service: Service): Link[] {
  const { id, projectId } = target;
  let url = target.url;
  if (service !== "auto" && !url?.startsWith("https:")) {
    const scope = projectId ? "p/" + projectId : "q/all";
    url = `https://${service}/webapp/#${scope}/tasks/${id}`;
  }
  if (!url)
    url = projectId
      ? `ticktick://widget.view.task.in.project/${projectId}/${id}`
      : "https://ticktick.com/webapp/#q/all/tasks/" + id;
  return [{ kind: "item", app: "TickTick", title: title.trim() || "TickTick", url }];
}

export async function lookupTickTickItem(bundle: string, current: WindowItem | null, service: Service) {
  const title = current?.taskTitle || (await getSelectedText().catch(() => "")).trim();
  if (!title || title.length > 500 || /[\r\n\0]/.test(title)) {
    throw new LinkingError("Open a TickTick item or select its full title.");
  }
  // Only return identifiers from the search. A selected row ID disambiguates identical titles.
  const result = await runOSA(
    "JavaScript",
    `function run(argv) {
       const app = Application(argv[0]);
       const raw = app.searchTasks(argv[1]);
       if (!raw || raw === "missing value") return "null";
       const tasks = JSON.parse(raw);
       if (!Array.isArray(tasks)) return "null";
       const matches = tasks.filter(task => typeof task.title === "string" && task.title.trim() === argv[1] &&
         (!argv[2] || task.id === argv[2]));
       if (matches.length !== 1) return "null";
       const { id, projectId } = matches[0];
       return JSON.stringify({ id, projectId });
     }`,
    bundle,
    title,
    current?.id || "",
  );
  const match = JSON.parse(result) as Target | null;
  if (typeof match?.id !== "string" || !/^[\da-f]{24}$/i.test(match.id))
    throw new LinkingError("No unique TickTick match. Open a single task or note.");
  const projectId =
    typeof match.projectId === "string" && /^[\w-]+$/.test(match.projectId) ? match.projectId : undefined;
  return tickTickItem(title, { id: match.id, projectId }, service);
}
