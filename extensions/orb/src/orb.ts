export const notRunning = "not-running";
export const noWindow = "no-window";
export const gone = "gone";

export type Tab = { spaceId: string; spaceName: string; id: string; title: string; url: string };
export type Space = { id: string; name: string; current: boolean; tabs: Tab[] };
export type FrontTab = { title: string | null; url: string | null };

// argv holds strings and JXA reads a number as a process id, which is how tests/live.ts reaches only its own twin.
// Orb answers -1728 to its Spaces terms while it has no normal window open.
const script = (body: string) => `function run(argv) {
  const orb = Application(Number(argv[0]) || argv[0]);
  if (!orb.running()) return "${notRunning}";
  const show = (target) => {
    orb.select(target);
    const front = orb.windows().find((w) => w.mode() === "normal");
    if (front) front.index = 1;
    orb.activate();
    return "ok";
  };
  try {
    ${body}
  } catch (e) {
    if (e.errorNumber === -1728) return "${noWindow}";
    throw e;
  }
}`;

export const listSpaces = script(`const ids = orb.spaces.id();
    const names = orb.spaces.name();
    const spaces = ids.map((id, i) => {
      const tabs = orb.spaces.byId(id).spaceTabs;
      return { id, name: names[i], ids: tabs.id(), titles: tabs.name(), urls: tabs.url(), idsAfter: tabs.id() };
    });
    return JSON.stringify({ current: orb.currentSpace.id(), spaces, idsAfter: orb.spaces.id() });`);

export const selectSpace = script(`const space = orb.spaces.byId(argv[1]);
    return space.exists() ? show(space) : "${gone}";`);

export const selectTab = script(`const tab = orb.spaces.byId(argv[1]).spaceTabs.byId(argv[2]);
    return tab.exists() ? show(tab) : "${gone}";`);

export const newWindow = script(`orb.Window().make();
    orb.activate();
    return "ok";`);

export const newPrivateWindow = script(`orb.newPrivateWindow();
    orb.activate();
    return "ok";`);

export const frontTab = script(`const front = orb.windows().find((w) => w.mode() === "normal");
    if (!front) return "${noWindow}";
    const tab = front.activeTab;
    return JSON.stringify({ title: tab.title(), url: tab.url() });`);

type Listed = {
  current: string;
  idsAfter: string[];
  spaces: {
    id: string;
    name: string | null;
    ids: string[];
    titles: (string | null)[];
    urls: (string | null)[];
    idsAfter: string[];
  }[];
};

export function spaceRows(output: string): Space[] {
  const { current, spaces, idsAfter }: Listed = JSON.parse(output);
  if (idsAfter.join("\n") !== spaces.map((s) => s.id).join("\n")) return [];
  return spaces.map((s) => {
    const name = s.name || "Untitled Space";
    const steady =
      s.titles.length === s.ids.length && s.urls.length === s.ids.length && s.idsAfter.join("\n") === s.ids.join("\n");
    const tabs = (steady ? s.ids : []).flatMap((id, i) => {
      const url = s.urls[i];
      return url ? [{ spaceId: s.id, spaceName: name, id, title: s.titles[i] || url, url }] : [];
    });
    return { id: s.id, name, current: s.id === current, tabs };
  });
}

export function markdownLink(tab: { title: string | null; url: string }): string {
  const text = (tab.title || tab.url).replace(/[\\[\]]/g, (c) => `\\${c}`);
  const url = tab.url.replace(/[()\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
  return `[${text}](${url})`;
}
