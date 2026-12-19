export const notRunning = "not-running";
export const noWindow = "no-window";
export const gone = "gone";
export const needsUpdate = "needs-update";
export const refused = "refused";
export const said = "said:";

export type Tab = { spaceId: string; spaceName: string; id: string; title: string; url: string };
export type Space = { id: string; name: string; current: boolean; tabs: Tab[] };
export type FrontTab = { title: string | null; url: string | null };

// argv holds strings and JXA reads a number as a process id, which is how tests/live.ts reaches only its own twin.
// Orb answers -1728 to its Spaces terms while it has no normal window open.
const script = (body: string, since = "") => `function run(argv) {
  const orb = Application(Number(argv[0]) || argv[0]);
  if (!orb.running()) return "${notRunning}";
  ${since}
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
    if (e.errorNumber === -1728) return /no window open/.test(e.message) ? "${noWindow}" : "${said}" + e.message;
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

// These use the scripting terms Orb 0.2.1 adds; an older Orb answers needs-update before any of them is sent.
const newer = (body: string) =>
  script(
    body,
    `const [major, minor, patch] = String(orb.version()).split(".").map(Number);
  if (!(major > 0 || minor > 2 || (minor === 2 && patch >= 1))) return "${needsUpdate}";`,
  );

export const openAddress = newer(`const space = argv[2] ? orb.spaces.byId(argv[2]) : null;
    if (space && !space.exists()) return "${gone}";
    const selecting = argv[3] !== "background";
    try {
      orb.openAddress(argv[1], space ? { in: space, selecting } : { selecting });
    } catch (e) {
      if (e.errorNumber === -1700) return "${refused}";
      throw e;
    }
    if (selecting) orb.activate();
    return "ok";`);

export const closeTab = newer(`const tab = argv[1] ? orb.spaces.byId(argv[1]).spaceTabs.byId(argv[2]) : orb.currentTab;
    if (argv[1] && !tab.exists()) return "${gone}";
    orb.close(tab);
    return "ok";`);

export const duplicateTab = newer(`orb.openAddress(orb.currentTab.url());
    return "ok";`);

export const cleanLink = newer(`const tab = orb.currentTab;
    return JSON.stringify({ title: tab.name(), url: tab.cleanURL() });`);

export const blockedCount = newer(`return JSON.stringify({ blocked: orb.currentTab.blockedCount() });`);
export const frontPage = newer(`const tab = orb.currentTab;
    return JSON.stringify({ id: tab.id(), title: tab.name(), url: tab.cleanURL(), blocked: tab.blockedCount() });`);

const front = (command: string) =>
  newer(`orb.${command}();
    orb.activate();
    return "ok";`);
export const toggleTweak = newer(`orb.toggleTweak();
    return "ok";`);
export const editTweak = front("editTweak");
export const zapElement = front("zapElement");
export const showWhatOrbSends = front("showWhatOrbSends");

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
