// What the pane beside one AI tool shows, and what ↵ does next. Pure: `mint-visuals.ts` draws it (`agentFieldSVG`).

import type { Agent } from "./agents-model";
import { isWorth, readyBytes, readyLeads } from "./agents-model";
import { isAtOrUnder, keepLine, optimizeLine, safeLine, toldApart, yoursLine } from "./agents-rows";
import type { AgentFile, FileWords } from "./agents-rows";
import { plural } from "./mint-cli";
import { FIELD_COLUMNS, FIELD_ROWS, allocateDots } from "./mint-visuals";
import type { Appearance, FieldBlock, FieldInput, FieldRow, GroupKey } from "./mint-visuals";

/** What this opening of the page gave back for one tool, and what it moved to the Trash. */
export type Came = { optimized: number; cleaned: number; deleted: number; trash: AgentFile[] };
export const NOTHING_CAME: Came = { optimized: 0, cleaned: 0, deleted: 0, trash: [] };
const cameBytes = (came: Came): number => came.optimized + came.cleaned + came.deleted;
export const trashBytes = (came: Came): number => came.trash.reduce((sum, file) => sum + file.bytes, 0);

/** What a run takes: Optimizable, the chosen Safe to clean, the chosen Yours, or what it moved to the Trash. */
export type RunWay = "optimize" | "clean" | "trash" | "delete";
/**
 * A run as the field shows it: `dots` of its `of` dots went. `bytes`: what the whole run gives back, as far as it is
 * known; `offered`: what the pane said it would, which its row counts down from.
 */
export type Motion = { way: RunWay; offered: number; bytes: number; dots: number; of: number; lead: boolean };
/** What a run took so far, by the dots that went. */
export const takenBytes = (motion: Motion | undefined): number =>
  motion && motion.of > 0 ? (motion.bytes * motion.dots) / motion.of : 0;

/** One tool by how it comes back; what is not worth a press stays with Keep. */
export type Ways = { optimizable: number; safeToClean: number; yours: number; keep: number };
export function waysShown(agent: Agent): Ways {
  const optimizable = isWorth(agent.back) ? agent.back : 0;
  const safeToClean = isWorth(agent.safe) ? agent.safe : 0;
  const yours = isWorth(agent.yours) ? agent.yours : 0;
  return { optimizable, safeToClean, yours, keep: Math.max(0, agent.bytes - optimizable - safeToClean - yours) };
}
export const waysPresent = (agent: Agent): GroupKey[] => {
  const ways = waysShown(agent);
  return (["optimizable", "safeToClean", "yours"] as const).filter((way) => ways[way] > 0);
};

const ORDER = ["optimizable", "safeToClean", "yours", "keep"] as const;
/** What it already has back, when that is worth a row: a large share of the tool, or a row among other colours. */
function givenShown(agent: Agent): number {
  const ways = waysShown(agent);
  if (ways.optimizable > 0 || !isWorth(agent.given)) return 0;
  return ways.safeToClean + ways.yours > 0 || agent.given >= agent.bytes * GIVEN_SHARE ? agent.given : 0;
}
const GIVEN_SHARE = 0.1;

/** The colours' columns, the Trash still in Yours, and past them the space that came back. */
function columnsOf(agent: Agent, came: Came): Record<GroupKey, number> {
  const ways = waysShown(agent);
  const back = cameBytes(came) || givenShown(agent);
  const weights = [ways.optimizable, ways.safeToClean, ways.yours + trashBytes(came), ways.keep, back];
  const columns = allocateDots(weights, FIELD_COLUMNS, 1);
  return { optimizable: columns[0], safeToClean: columns[1], yours: columns[2], keep: columns[3] };
}

const RUN_BLOCK: Record<RunWay, (typeof ORDER)[number]> = {
  optimize: "optimizable",
  clean: "safeToClean",
  trash: "yours",
  delete: "yours",
};
/** How many dots a run of `bytes` takes off the field: its share of its colour, a whole colour whole. */
export function runDots(agent: Agent, came: Came, way: RunWay, bytes: number): number {
  const block = RUN_BLOCK[way];
  const whole = waysShown(agent)[block] + (block === "yours" ? trashBytes(came) : 0);
  const dots = columnsOf(agent, came)[block] * FIELD_ROWS;
  return whole > 0 ? Math.max(1, Math.min(dots, Math.round((bytes / whole) * dots))) : 0;
}

/** Keep's tones when a tool has no colour: what it is made of, largest first. */
const SHADES = [1, 0.68, 0.46, 0.3, 0.2];

export type PaneState = {
  appearance: Appearance;
  size: (bytes: number) => string;
  came?: Came;
  motion?: Motion;
  /** A look for what can come back, under way: its share done. */
  looking?: number;
  /** When what can come back was last looked at; undefined: never. */
  offerAt?: number;
  /** Said under the rows: an old Scan, or that Mint is not here. */
  note?: string;
};

/** A figure that counts: "0 GB" at its end or start, never "0 B". */
const counted = (size: PaneState["size"], bytes: number, whole: number): string =>
  bytes >= 1 ? size(bytes) : `0 ${size(whole).split(" ")[1] ?? ""}`.trim();

/** One tool: the figure, its field, and a row for each way. */
export function agentPane(agent: Agent, state: PaneState): FieldInput {
  const { size, motion } = state;
  const came = state.came ?? NOTHING_CAME;
  const ways = waysShown(agent);
  const columns = columnsOf(agent, came);
  const inTrash = trashBytes(came);
  const onDisk = agent.bytes + inTrash;
  const back = cameBytes(came);
  const files = (way: GroupKey) => agent.files.filter((file) => file.way === way);
  const taken = takenBytes(motion);
  const leaves = motion && motion.way !== "trash" ? taken : 0;
  // A row counts down from what it said, to what the run leaves of it.
  const left = (run: RunWay, bytes: number) =>
    motion?.way === run
      ? counted(size, Math.max(0, bytes - (motion.offered * motion.dots) / Math.max(1, motion.of)), bytes)
      : size(bytes);

  const rows: FieldRow[] = [];
  if (ways.optimizable > 0)
    rows.push({
      way: "optimizable",
      title: "Optimizable",
      line: optimizeLine(agent.tool),
      value: left("optimize", ways.optimizable),
    });
  else if (isWorth(came.optimized) || givenShown(agent) > 0)
    rows.push({
      way: "optimizable",
      title: "Optimized",
      line: "Nothing was deleted.",
      value: `${size(came.optimized || agent.given)} back`,
      out: true,
    });
  if (ways.safeToClean > 0)
    rows.push({
      way: "safeToClean",
      title: "Safe to clean",
      line: safeLine(files("safeToClean"), agent.title),
      value: left("clean", ways.safeToClean),
    });
  else if (isWorth(came.cleaned))
    rows.push({
      way: "safeToClean",
      title: "Cleaned",
      line: "Deleted. Nothing you need went with it.",
      value: `${size(came.cleaned)} back`,
      out: true,
    });
  if (ways.yours + inTrash > 0) {
    const many = came.trash.length;
    rows.push({
      way: "yours",
      title: "Yours",
      line: many
        ? `${many === 1 ? "1 item is" : `${many} items are`} in the Trash. Delete ${many === 1 ? "it" : "them"} to get the space.`
        : yoursLine(files("yours")),
      value: left("delete", ways.yours + inTrash),
    });
  }
  const parts = agent.parts;
  if (rows.length)
    rows.push({ way: "keep", title: "Keep", line: keepLine(files("keep"), parts), value: size(ways.keep) });
  const plain = rows.length === 0 && parts.length > 0;
  const shares = plain
    ? allocateDots(
        parts.map((part) => part.bytes),
        FIELD_COLUMNS,
        1,
      )
    : [];
  if (plain)
    parts.forEach(({ title, bytes }, index) =>
      rows.push({ way: "keep", title, value: size(bytes), shade: SHADES[index] }),
    );

  const blocks: FieldBlock[] = plain
    ? shares.map((share, index) => ({ way: "keep", columns: share, shade: SHADES[index] }))
    : ORDER.map((way) => ({ way, columns: columns[way] }));
  const trash = blocks.find((block) => block.way === "yours");
  if (trash && ways.yours + inTrash > 0) {
    const drained = Math.round((inTrash / (ways.yours + inTrash)) * trash.columns * FIELD_ROWS);
    trash.dimmed =
      motion?.way === "delete"
        ? Math.max(0, drained - motion.dots)
        : drained + (motion?.way === "trash" ? motion.dots : 0);
  }
  const block = motion && motion.way !== "trash" ? ORDER.indexOf(RUN_BLOCK[motion.way]) : -1;
  return {
    appearance: state.appearance,
    ...headline(agent, state, { came, taken, leaves, onDisk, back, inTrash, yours: ways.yours }),
    blocks,
    ...(motion && block >= 0 ? { gone: { block, dots: motion.dots, lead: motion.lead } } : {}),
    rows,
    ...(state.note ? { note: state.note } : {}),
  };
}

function headline(
  agent: Agent,
  { size, motion, looking, offerAt }: PaneState,
  now: { came: Came; taken: number; leaves: number; onDisk: number; back: number; inTrash: number; yours: number },
): Pick<FieldInput, "figure" | "label" | "aside"> {
  const { taken, leaves, onDisk, back, inTrash } = now;
  if (motion?.way === "trash")
    return { figure: counted(size, inTrash + taken, motion.bytes), label: "in the Trash", aside: `of ${size(onDisk)}` };
  if (motion)
    return { figure: counted(size, back + taken, motion.bytes), label: "back", aside: `now ${size(onDisk - leaves)}` };
  // A look runs beside the figures there are: only the words on the right move.
  const share = looking === undefined ? undefined : `Looking · ${Math.floor(looking * 100)}%`;
  if (inTrash > 0) return { figure: size(inTrash), label: "in the Trash", aside: share ?? `of ${size(onDisk)}` };
  if (isWorth(back)) return { figure: size(back), label: "back", aside: share ?? `now ${size(onDisk)}` };
  const ready = readyBytes(agent);
  if (readyLeads(ready, now.yours, onDisk))
    return { figure: size(ready), label: "can come back", aside: share ?? `of ${size(onDisk)}` };
  if (now.yours > 0)
    return { figure: size(onDisk), label: "on this Mac", aside: share ?? `${size(now.yours)} is up to you` };
  if (givenShown(agent) > 0)
    return { figure: size(agent.given), label: "already back", aside: share ?? `now ${size(onDisk)}` };
  const nothing = offerAt === undefined ? undefined : "nothing to get back";
  return { figure: size(onDisk), label: "on this Mac", aside: share ?? nothing };
}

/** One line of the file list: how much it is, which dots are its own, what it is, what choosing it does, where it is. */
export function filePane(
  agent: Agent,
  line: { way: GroupKey; bytes: number; before: number },
  words: FileWords & { path: string },
  state: Pick<PaneState, "appearance" | "size" | "came">,
): FieldInput {
  const came = state.came ?? NOTHING_CAME;
  const columns = columnsOf(agent, came);
  const ways = waysShown(agent);
  const whole = Math.max(1, ways[line.way] + (line.way === "yours" ? trashBytes(came) : 0));
  const blocks: FieldBlock[] = ORDER.map((way) => {
    const dots = columns[way] * FIELD_ROWS;
    if (way !== line.way || dots === 0) return { way, columns: columns[way] };
    const from = Math.min(dots - 1, Math.floor((line.before / whole) * dots));
    const to = Math.min(dots, Math.max(from + 1, Math.round(((line.before + line.bytes) / whole) * dots)));
    return { way, columns: columns[way], lit: [from, to] };
  });
  return {
    appearance: state.appearance,
    figure: state.size(line.bytes),
    label: "",
    aside: `of ${state.size(agent.bytes + trashBytes(came))}`,
    blocks,
    one: true,
    facts: [
      { text: words.know, title: "What to know" },
      { text: words.then.text, title: words.then.title },
      { text: words.path, title: "Where", path: true },
    ],
  };
}

export type NextStep = "optimize" | "clean" | "scan" | "delete" | "choose" | "look" | "open";
/** What ↵ does on a tool: what deletes nothing first, then what is safe, then what only the person can choose. */
export function nextStep(
  agent: Agent,
  /** `scanOld`: Mint's Scan is past its day, and Mint removes nothing it listed (`LastScanStore.ttl`). */
  input: { came?: Came; cleans: boolean; offerAt?: number; scanOld?: boolean },
): NextStep {
  if (isWorth(agent.back)) return "optimize";
  // What needs nothing deleted comes first, so Mint looks for it (once, for every tool) before anything is cleaned.
  if (input.offerAt === undefined) return "look";
  if (isWorth(agent.safe) && input.cleans) return input.scanOld ? "scan" : "clean";
  if (input.came?.trash.length) return "delete";
  if (isWorth(agent.yours)) return "choose";
  return "open";
}

/** The caches a person did not leave out, by what they are: "Clean Caches", "Remove 2 Finished Worktrees". */
export function cleanTitle(files: AgentFile[]): string | undefined {
  if (!files.length) return undefined;
  const finished = files.filter((file) => file.kind === "finished").length;
  if (files.every((file) => file.kind === "cache")) return "Clean Caches";
  if (files.every((file) => file.kind === "build")) return "Clean Build Output";
  if (finished < files.length) return `Clean ${files.length} Items`;
  return finished === 1 ? "Remove 1 Finished Worktree" : `Remove ${finished} Finished Worktrees`;
}

// ---------------------------------------------------------------------------
// What the page keeps while it is open: the ticks, and a tool as a run left it until the disk is read again.
// ---------------------------------------------------------------------------

export type Ticks = ReadonlyMap<string, boolean>;
/** Safe to clean starts ticked, Yours never does. */
export const isChosen = (file: AgentFile, ticks: Ticks): boolean =>
  file.id !== undefined && (ticks.get(file.id) ?? file.way === "safeToClean");

/** Rows Mint says cannot go now ("Close Claude before cleaning its cache") are no space to get back: they stay in Keep. */
export function heldBack(agent: Agent, isHeld: (id: string) => boolean): Agent {
  const held = new Set(
    agent.files.filter((file) => file.way === "safeToClean" && file.id !== undefined && isHeld(file.id)),
  );
  if (!held.size) return agent;
  const bytes = [...held].reduce((sum, file) => sum + file.bytes, 0);
  return {
    ...agent,
    safe: Math.max(0, agent.safe - bytes),
    files: agent.files.map((file) => (held.has(file) ? { ...file, way: "keep" } : file)),
  };
}

/** A run ended: what it took, and which rows went. */
export type Ended = { way: RunWay; bytes: number; done: AgentFile[]; whole: boolean };

export function cameAfter(came: Came, ended: Ended): Came {
  if (ended.way === "optimize") return { ...came, optimized: came.optimized + ended.bytes };
  if (ended.way === "clean") return { ...came, cleaned: came.cleaned + ended.bytes };
  if (ended.way === "trash") return { ...came, trash: [...came.trash, ...ended.done] };
  const gone = new Set(ended.done);
  return { ...came, deleted: came.deleted + ended.bytes, trash: came.trash.filter((file) => !gone.has(file)) };
}

/** Build output goes to the Trash with the worktree it is in; Mint lists it apart, as safe to clean. */
export const insideOf = (agent: Agent, file: AgentFile): AgentFile[] =>
  file.kind === "worktree"
    ? agent.files.filter((other) => other.kind === "build" && isAtOrUnder(other.path, file.path))
    : [];
/** A worktree as the Trash has it: with what a build made in it. */
export const withInside = (agent: Agent, file: AgentFile): AgentFile => ({
  ...file,
  bytes: insideOf(agent, file).reduce((sum, inside) => sum + inside.bytes, file.bytes),
});

/** The tool's figures less what a run took: shown until the disk is read again, a second or two later. */
export function agentAfter(agent: Agent, ended: Ended): Agent {
  // What is in the Trash is out of the tool's folders already.
  if (ended.way === "delete") return agent;
  if (ended.way === "optimize")
    return {
      ...agent,
      bytes: Math.max(0, agent.bytes - ended.bytes),
      back: ended.whole ? 0 : Math.max(0, agent.back - ended.bytes),
      given: agent.given + ended.bytes,
    };
  const gone = new Set<AgentFile>();
  for (const { id } of ended.done)
    for (const file of agent.files)
      if (file.id !== undefined && file.id === id) [file, ...insideOf(agent, file)].forEach((one) => gone.add(one));
  const took = (way?: AgentFile["way"]) =>
    [...gone].reduce((sum, file) => (way === undefined || file.way === way ? sum + file.bytes : sum), 0);
  return {
    ...agent,
    bytes: Math.max(0, agent.bytes - took()),
    safe: Math.max(0, agent.safe - took("safeToClean")),
    yours: Math.max(0, agent.yours - took("yours")),
    files: agent.files.filter((file) => !gone.has(file)),
  };
}

/** How many more dots go in one beat: a column at the most, and a small run still takes about a second. */
export function nextDots(shown: number, target: number, of: number): number {
  return Math.min(target, shown + Math.max(1, Math.min(FIELD_ROWS, Math.ceil(of / 8))));
}

/** The dots Mint has finished: by the bytes of the rows it named, all of them only once each is named. */
export function settledDots(weights: ReadonlyMap<string, number>, settled: Iterable<string>, of: number): number {
  let whole = 0;
  for (const bytes of weights.values()) whole += Math.max(0, bytes);
  let done = 0;
  for (const id of new Set(settled)) done += Math.max(0, weights.get(id) ?? 0);
  return whole > 0 ? Math.min(of, Math.floor((done / whole) * of + 1e-9)) : 0;
}

/** One line: a row of Mint's Scan, a few that go together, a folder that stays, or what Optimize takes as a whole. */
export type FileLine = {
  key: string;
  way: GroupKey;
  title: string;
  bytes: number;
  path: string;
  file?: AgentFile;
  trashed?: true;
};

/** A tool's lines in the field's order, so each line's dots are where its colour is. */
export function linesOf(agent: Agent, came: Came): Array<{ way: GroupKey; lines: FileLine[] }> {
  const ways = waysShown(agent);
  const gone = new Set(came.trash.map((file) => file.id));
  const files = toldApart(agent.files, came.trash).filter((file) => file.id === undefined || !gone.has(file.id));
  const keyed = (file: AgentFile, index: number): FileLine => ({
    key: file.id ?? `${file.kind}:${index}:${file.path}`,
    way: file.way,
    title: file.title,
    bytes: file.bytes,
    path: file.path,
    file,
  });
  const of = (way: AgentFile["way"]) => files.filter((file) => file.way === way).map(keyed);
  const parts = agent.parts.map(({ title, bytes, path }): FileLine => ({
    key: `part:${title}`,
    way: "keep",
    title,
    bytes,
    path: path ?? agent.folder ?? "",
    file: { way: "keep", kind: "part", title, bytes, path: path ?? agent.folder ?? "" },
  }));
  const trashed = came.trash.map((file, index): FileLine => ({
    // The key it had: the row that was selected stays selected, now with what the Trash offers.
    ...keyed(file, index),
    trashed: true,
  }));
  const copies = agent.backCopies >= agent.back * 0.5;
  const optimizable: FileLine[] = ways.optimizable
    ? [
        {
          key: "optimizable",
          way: "optimizable",
          title: copies ? "Repeated files" : `${plural(agent.backFiles, "file")}, stored smaller`,
          bytes: ways.optimizable,
          path: agent.folder ?? "",
        },
      ]
    : [];
  return [
    { way: "optimizable" as const, lines: optimizable },
    { way: "safeToClean" as const, lines: ways.safeToClean ? of("safeToClean") : [] },
    { way: "yours" as const, lines: [...(ways.yours ? of("yours") : []), ...trashed] },
    { way: "keep" as const, lines: [...of("keep"), ...parts] },
  ].filter(({ lines }) => lines.length > 0);
}
