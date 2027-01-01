import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { appearanceNow } from "./appearance";
import type { Agent } from "./agents-model";
import { NOTHING_CAME, agentPane, filePane, insideOf, isChosen, linesOf } from "./agents-pane";
import type { Came, FileLine, Motion, Ticks } from "./agents-pane";
import { canChoose, fileWords, isTalk, optimizeLine } from "./agents-rows";
import type { AgentFile } from "./agents-rows";
import type { RowSaid } from "./agents-run";
import type { Feed } from "./free-disk-list";
import { formatCompact, plural, shortPath } from "./mint-cli";
import { GROUPS, PANE_WIDTH, agentFieldSVG, markdownImage, wayInk } from "./mint-visuals";
import type { GroupKey } from "./mint-visuals";

/** The page as the list of files sees it: a pushed view does not follow its parent's state, so it reads this. */
export type AgentsPage = {
  agents: Agent[];
  came: Record<string, Came>;
  ticks: Ticks;
  said: ReadonlyMap<string, RowSaid>;
  asking: boolean;
  /** Mint's Scan is past its day: nothing it listed can be chosen. */
  scanOld: boolean;
  installed: boolean;
  /** The run on the page, and whose it is. */
  running?: { tool: string; motion?: Motion };
};
export type AgentsActs = {
  optimize: (tool: string, lookOnly?: boolean) => void;
  clean: (tool: string) => void;
  trash: (tool: string) => void;
  /** All this page moved to the Trash of the tool's, or only the one. */
  deleteFromTrash: (tool: string, one?: AgentFile) => void;
  tick: (changes: Array<[string, boolean]>) => void;
  /** Mint's words for the rows, and which cannot go now. */
  ask: () => void;
  open: (command: "mint-scan" | "mint-conversations", bucket?: string) => void;
  openTrash: () => void;
};

const TICK_ALL_KEY: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "t" };
const titleOf = (way: GroupKey): string => GROUPS.find((group) => group.key === way)!.title;

/** How many conversations a tool holds: what a person knows them by, where a size says little. */
function talksWords({ conversations }: Agent, file: AgentFile): string | undefined {
  if (!conversations || file.kind !== "part" || file.title !== "Conversations") return undefined;
  const recent = conversations.recent > 0 ? `, ${conversations.recent.toLocaleString("en-US")} of them this week` : "";
  return `${plural(conversations.count, "conversation")}${recent}.`;
}

/**
 * ⌘T on a tool (2026-12-24, Yukun: "你要不要把文件都列出来呀 … yours 和 keep 这种其实用户如果想删的话，在这里是不是也可以让他勾删掉"):
 * what goes is listed one by one, what is only stored smaller in one line. Safe to clean starts ticked, Yours never does.
 */
export function AgentFiles({
  tool,
  feed,
  acts,
}: {
  tool: string;
  feed: Feed<AgentsPage>;
  acts: { current: AgentsActs };
}) {
  const page = useSyncExternalStore(feed.subscribe, feed.get);
  const [selected, setSelected] = useState<string | undefined>();
  const agent = page.agents.find((one) => one.tool === tool);
  const { installed, scanOld } = page;
  useEffect(() => {
    if (installed && !scanOld) acts.current.ask();
  }, []);
  if (!agent)
    return (
      <List
        isLoading={page.asking || page.agents.length === 0}
        navigationTitle="AI Agents"
        searchBarPlaceholder="AI tools on this Mac"
      >
        <List.EmptyView icon={Icon.CheckCircle} title="Nothing left here" />
      </List>
    );
  const came = page.came[tool] ?? NOTHING_CAME;
  const sections = linesOf(agent, came);
  const mine = page.running?.tool === tool ? page.running : undefined;
  return (
    <List
      isShowingDetail
      isLoading={page.asking || Boolean(page.running)}
      navigationTitle={`AI Agents › ${agent.title}`}
      searchBarPlaceholder={`Search ${agent.title}…`}
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      {sections.map(({ way, lines }) => {
        const free = (line: FileLine) =>
          installed &&
          !scanOld &&
          !line.trashed &&
          line.file &&
          canChoose(line.file, page.said.get(line.file.id ?? "")?.blocked);
        const choices = lines.filter(free);
        const chosen = choices.filter((line) => isChosen(line.file!, page.ticks));
        const chosenBytes = chosen.reduce((sum, line) => sum + line.bytes, 0);
        const subtitle =
          way === "optimizable"
            ? "Nothing is deleted"
            : way === "keep"
              ? "Stays"
              : chosen.length
                ? `${formatCompact(chosenBytes)} chosen · ⌃X ${way === "safeToClean" ? "deletes" : "to Trash"}`
                : choices.length
                  ? "Nothing chosen"
                  : undefined;
        let before = 0;
        return (
          <List.Section key={way} title={titleOf(way)} subtitle={subtitle}>
            {lines.map((line) => {
              const at = before;
              before += line.bytes;
              return (
                <FileRow
                  key={line.key}
                  agent={agent}
                  came={came}
                  line={line}
                  before={at}
                  page={page}
                  motion={line.key === selected ? mine?.motion : undefined}
                  busy={Boolean(page.running)}
                  choices={choices}
                  chosen={chosen}
                  acts={acts}
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}

function FileRow(props: {
  agent: Agent;
  came: Came;
  line: FileLine;
  before: number;
  page: AgentsPage;
  motion?: Motion;
  busy: boolean;
  choices: FileLine[];
  chosen: FileLine[];
  acts: { current: AgentsActs };
}) {
  const { agent, came, line, before, page, motion, busy, choices, chosen, acts } = props;
  const { file, way, trashed } = line;
  const appearance = appearanceNow();
  const said = page.said.get(file?.id ?? "");
  const choosable = choices.includes(line);
  const ticked = chosen.includes(line);
  const talk = Boolean(file && !trashed && isTalk(file, agent.tool));
  const ink = wayInk(way, appearance);
  const icon =
    way === "optimizable"
      ? { source: Icon.CheckCircle, tintColor: ink }
      : trashed
        ? { source: Icon.Trash, tintColor: ink }
        : choosable
          ? { source: ticked ? Icon.CheckCircle : Icon.Circle, tintColor: ticked ? ink : Color.SecondaryText }
          : talk && way !== "keep"
            ? { source: Icon.SpeechBubble, tintColor: ink }
            : { source: Icon.Lock, tintColor: Color.SecondaryText };

  const words = trashed
    ? {
        know: "In the Trash. You can still put it back.",
        then: { title: "To get the space", text: "Delete it from the Trash." },
      }
    : file
      ? fileWords(file, agent.title, {
          facts: said?.facts ?? talksWords(agent, file),
          blocked: said?.blocked,
          hasBuild: insideOf(agent, file).length > 0,
        })
      : {
          know: optimizeLine(agent.tool),
          then: { title: "What happens", text: "The files take less space. Each one stays where it is." },
        };
  // During a run the whole tool is what moves, on the line that is looked at; no other line is drawn again for it.
  const { know, then } = words;
  const markdown = useMemo(() => {
    const pane = motion
      ? agentPane(agent, { appearance, size: formatCompact, came, motion })
      : filePane(
          agent,
          { way, bytes: line.bytes, before },
          { know, then, path: shortPath(line.path) },
          { appearance, size: formatCompact, came },
        );
    const { svg, height } = agentFieldSVG(pane);
    return markdownImage(svg, PANE_WIDTH, height, `${line.title}: ${formatCompact(line.bytes)}`);
  }, [agent, came, motion, appearance, line.key, line.bytes, before, know, then.title, then.text]);

  const finder = line.path && !trashed ? <Action.ShowInFinder path={line.path} /> : null;
  const allTicked = choices.length > 0 && chosen.length === choices.length;
  const many = chosen.length;
  const toggleTitle = ticked ? "Leave Out" : "Choose";
  const allTitle = allTicked ? "Leave Out All" : "Choose All";
  // The first is ↵: what the line itself is for.
  const first = busy ? (
    <Action title="On Its Way…" icon={Icon.CircleProgress} />
  ) : way === "optimizable" ? (
    <Action title={`Optimize ${agent.title}`} icon={Icon.Stars} onAction={() => acts.current.optimize(agent.tool)} />
  ) : trashed ? (
    <Action
      title="Delete from Trash…"
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={() => acts.current.deleteFromTrash(agent.tool, file)}
    />
  ) : choosable ? (
    <Action
      title={toggleTitle}
      icon={ticked ? Icon.Circle : Icon.CheckCircle}
      onAction={() => acts.current.tick([[file!.id!, !ticked]])}
    />
  ) : talk && page.installed ? (
    <Action
      title="Open AI Conversations"
      icon={Icon.SpeechBubble}
      onAction={() => acts.current.open("mint-conversations")}
    />
  ) : page.installed && page.scanOld && file?.id ? (
    <Action
      title="Scan Again in Free Disk"
      icon={Icon.ArrowClockwise}
      onAction={() => acts.current.open("mint-scan")}
    />
  ) : page.installed && file?.kind === "inUse" ? (
    <Action
      title={(file.count ?? 1) === 1 ? "See It in Free Disk" : "See Them in Free Disk"}
      icon={Icon.HardDrive}
      onAction={() => acts.current.open("mint-scan", "keep")}
    />
  ) : null;
  return (
    <List.Item
      id={line.key}
      icon={icon}
      title={line.title}
      keywords={[line.path]}
      accessories={[{ text: formatCompact(line.bytes) }]}
      detail={<List.Item.Detail markdown={markdown} />}
      actions={
        <ActionPanel>
          {first}
          {trashed ? (
            <Action title="Open Trash" icon={Icon.Finder} onAction={() => acts.current.openTrash()} />
          ) : (
            finder
          )}
          {!busy && choosable && many ? (
            <Action
              title={
                way === "safeToClean"
                  ? `Delete ${plural(many, "Chosen Item")}…`
                  : `Move ${plural(many, "Chosen Item")} to Trash`
              }
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => (way === "safeToClean" ? acts.current.clean(agent.tool) : acts.current.trash(agent.tool))}
            />
          ) : null}
          {!busy && choosable && choices.length > 1 ? (
            <Action
              title={allTitle}
              icon={allTicked ? Icon.Circle : Icon.CheckCircle}
              shortcut={TICK_ALL_KEY}
              onAction={() => acts.current.tick(choices.map((choice) => [choice.file!.id!, !allTicked]))}
            />
          ) : null}
          {line.path ? <Action.CopyToClipboard title="Copy Path" content={line.path} /> : null}
        </ActionPanel>
      }
    />
  );
}
