import {
  Action,
  ActionPanel,
  Alert,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  confirmAlert,
  launchCommand,
  open,
  showToast,
  useNavigation,
} from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { homedir } from "node:os";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { appearanceNow } from "./appearance";
import { AskingMintRow } from "./asking-mint";
import { AgentFiles } from "./agents-files";
import type { AgentsActs, AgentsPage } from "./agents-files";
import { agentsTotal, isStaleOffer, isWorth, readyLeads } from "./agents-model";
import type { Agent } from "./agents-model";
import { optimizeAgent } from "./agents-optimize";
import {
  NOTHING_CAME,
  agentAfter,
  withInside,
  agentPane,
  cameAfter,
  cleanTitle,
  heldBack,
  isChosen,
  nextStep,
  runDots,
  takenBytes,
  waysPresent,
  waysShown,
} from "./agents-pane";
import type { Came, Ended, Motion, NextStep, Ticks } from "./agents-pane";
import { agentsStamp, keptAgents, readAgentsPatiently } from "./agents-read";
import { askSaved, clearFiles, endedTitle, keptSaid, lookInTrash, saidOf, trashFolder } from "./agents-run";
import type { RowSaid } from "./agents-run";
import type { AgentFile } from "./agents-rows";
import { runConfirmedInMint } from "./confirm-in-mint";
import { appFor } from "./free-disk-icons";
import { createFeed, planQuestion } from "./free-disk-list";
import { OPTIMIZE_KEY, runningClean } from "./free-disk-steps";
import { windowWords } from "./growth-parts";
import { formatCompact, openMint } from "./mint-cli";
import type { MintCLIVersion } from "./mint-cli";
import { COULD_NOT_FINISH, STATUS_WORDS, STILL_MEASURING } from "./mint-model";
import { NATIVE_APPROVAL_CAPABILITY, hasCapability } from "./mint-parity";
import type { TrashRemoval } from "./mint-parity";
import { keptSizes } from "./mint-plan";
import { GROUPS, PANE_WIDTH, agentFieldSVG, markdownImage, rowFits, wayDotsIcon } from "./mint-visuals";
import { MissingMint } from "./missing-mint";
import { SAVED_DAY_MS } from "./older-scan";
import { usePlanWall } from "./plan-wall";
import { scanEstimatedFraction } from "./progress-estimate";
import { scannedAgo } from "./recent-answer";
import { useDrain } from "./use-drain";
import { useMintCLI } from "./use-mint-cli";
import { WATCH_MS } from "./use-mint-changes";
import { useRead } from "./use-read";
import { expectedDuration } from "./use-wait";

/** Mint's commands that list one tool's conversations. */
const TALK_TOOLS = new Set(["codex", "claudeCode"]);
/** Mint 1.1.9: its last Scan, listed with a session to act on. */
const SAVED_CAPABILITY = "surface.saved.v1";
/** A look's share done moves this often. */
const LOOK_BEAT_MS = 500;

type Launch = LaunchProps<{ launchContext?: { tool?: string } }>;
type Looking = { tool: string; token: string; startedAt: number };

/**
 * AI Agents (2026-12-23): what each AI tool keeps on this Mac by how it comes back, and ↵ gets it back: first what
 * deletes nothing, then what is safe, then what only the person can choose. Without Mint the sizes are here all the
 * same, and ↵ installs it.
 */
export default function Command({ launchContext }: Launch) {
  const { resolution, recheck } = useMintCLI();
  const [installing, setInstalling] = useState(false);
  if (resolution.status === "ready")
    return <Agents cli={resolution.path} version={resolution.version} opens={launchContext?.tool} />;
  if (resolution.status !== "not-found" || installing) return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <Agents opens={launchContext?.tool} onInstall={() => setInstalling(true)} />;
}

async function openCommand(name: string, title: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    // Raycast refuses when that command is turned off in its settings.
    await showFailureToast(error, { title: `${title} did not open` });
  }
}

function Agents({
  cli,
  version,
  opens,
  onInstall,
}: {
  cli?: string;
  version?: MintCLIVersion;
  opens?: string;
  onInstall?: () => void;
}) {
  const [kept] = useState(() => keptAgents());
  const [looking, setLooking] = useState<Looking | undefined>();
  // A run from its ↵ until its last dot went; what is running is `drain`'s and `looking`'s to say.
  const [busy, setBusy] = useState<string | undefined>();
  const busyNow = useRef(false);
  // What this opening gave back, and each tool as its last run left it until the disk is read again.
  const [came, setCame] = useState<Record<string, Came>>({});
  const [left, setLeft] = useState<Record<string, Agent>>({});
  const [ticks, setTicks] = useState<Ticks>(new Map());
  const [said, setSaid] = useState<ReadonlyMap<string, RowSaid>>(() => (cli ? keptSaid() : new Map()));
  const [asking, setAsking] = useState(false);
  const [pastItsDay, setPastItsDay] = useState(false);
  const { push } = useNavigation();
  const drain = useDrain();
  const wall = usePlanWall(cli ?? "");
  // The first wait was not enough, and the disk is being asked again by itself.
  const [still, setStill] = useState(false);
  const fresh = useRead(async (signal) => {
    setStill(false);
    const read = await readAgentsPatiently({ signal, onStill: () => setStill(true) });
    // The disk itself again: nothing left to correct.
    if (read) setLeft({});
    return read;
  }, true);
  const read = fresh.data ?? kept;

  // Mint scanned, optimized or recorded while this page is open: read again, never during a run of its own, nor while a
  // read is under way (it would stop that one and, on a slow disk, never finish).
  const watch = useRef({ stamp: read?.stamp, reading: fresh.loading });
  watch.current = { stamp: read?.stamp, reading: fresh.loading };
  useEffect(() => {
    const timer = setInterval(() => {
      const { stamp, reading } = watch.current;
      if (busyNow.current || reading || stamp === undefined || agentsStamp() === stamp) return;
      setPastItsDay(false);
      fresh.read();
    }, WATCH_MS);
    return () => clearInterval(timer);
  }, []);

  const { draining } = drain;
  const answer = read?.answer;
  // A run's own tool stays as it was at its ↵: the dots say what went.
  const agents = useMemo(
    () =>
      (answer?.agents ?? []).map((agent) => {
        if (draining?.tool === agent.tool) return draining.agent;
        return heldBack(left[agent.tool] ?? agent, (id) => said.get(id)?.blocked !== undefined);
      }),
    [answer, left, said, draining?.agent],
  );
  const scanAt = answer?.scanAt;
  const scanOld =
    pastItsDay ||
    scanAt === undefined ||
    Date.now() - scanAt > SAVED_DAY_MS ||
    !hasCapability(version, SAVED_CAPABILITY);

  const latest = useRef({ agents, came, ticks });
  latest.current = { agents, came, ticks };
  const agentNow = (tool: string) => latest.current.agents.find((agent) => agent.tool === tool);
  const cameNow = (tool: string) => latest.current.came[tool] ?? NOTHING_CAME;

  /** One run at a time, on this page and with Free Disk's: from ↵ until its last dot went and the disk is read. */
  const run = async (tool: string, work: (agent: Agent) => Promise<Ended | undefined>) => {
    const agent = agentNow(tool);
    if (!cli || !agent || busyNow.current) return;
    busyNow.current = true;
    setBusy(tool);
    try {
      const ended = await work(agent);
      if (ended && (ended.bytes > 0 || ended.done.length)) {
        setCame((all) => ({ ...all, [tool]: cameAfter(all[tool] ?? NOTHING_CAME, ended) }));
        setLeft((all) => ({ ...all, [tool]: agentAfter(agent, ended) }));
      }
    } finally {
      busyNow.current = false;
      setBusy(undefined);
      setLooking(undefined);
      drain.clear();
      fresh.read();
    }
  };

  /** Says why a run did not do it: the week's plan page, or Mint's own words. */
  const failed = async (toast: Toast, error: unknown, asked: number) => {
    if (await wall.refused(asked)) return toast.hide();
    toast.style = Toast.Style.Failure;
    toast.title = COULD_NOT_FINISH;
    toast.message = error instanceof Error ? error.message : String(error);
  };

  const optimize = (tool: string, lookOnly = false) =>
    run(tool, async (agent) => {
      if (runningClean()) {
        await showToast({ style: Toast.Style.Success, title: GOING });
        return undefined;
      }
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: lookOnly ? LOOKING : `Optimizing ${agent.title}…`,
      });
      try {
        const end = await optimizeAgent({
          cli: cli!,
          tool,
          home: homedir(),
          lookOnly,
          said: (step) => {
            if (step.step === "looking") return setLooking({ tool, token: step.token, startedAt: step.startedAt });
            setLooking(undefined);
            const offered = agent.back || [...step.items.values()].reduce((sum, bytes) => sum + bytes, 0);
            const dots = runDots(agent, cameNow(tool), "optimize", offered);
            drain.begin({ agent, way: "optimize", offered, dots, token: step.token, weights: step.items });
          },
        });
        if (end.status === "looked") {
          toast.style = Toast.Style.Success;
          toast.title = isWorth(end.bytes) ? `${formatCompact(end.bytes)} can come back` : "Nothing more to get back";
          toast.message = isWorth(end.bytes) ? "Nothing deleted" : undefined;
          return undefined;
        }
        const { outcome, whole } = end;
        const { bytes } = outcome.receipt;
        await drain.end(bytes, whole ? 1 : Math.min(1, bytes / Math.max(1, agent.back)));
        if (outcome.held) {
          await toast.hide();
          wall.held(outcome.heldBytes);
        } else {
          toast.style = outcome.problem ? Toast.Style.Failure : Toast.Style.Success;
          toast.title = endedTitle("optimize", bytes, outcome.problem);
          toast.message = outcome.problem;
        }
        return { way: "optimize", bytes, done: [], whole };
      } catch (error) {
        await failed(toast, error, agent.back);
        return undefined;
      }
    });

  /** The ticked rows of one group: Safe to clean deleted after one question, Yours to the Trash. */
  const clear = (tool: string, how: "clean" | "trash") =>
    run(tool, async (agent) => {
      const files = chosenFiles(agent, how === "clean" ? "safeToClean" : "yours", latest.current.ticks);
      if (!files.length) return undefined;
      const asked = bytesOf(files);
      if (how === "clean" && !(await confirmed(files))) return undefined;
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: how === "clean" ? "Cleaning…" : "Moving to the Trash…",
      });
      try {
        const end = await clearFiles({
          cli: cli!,
          files,
          how,
          said: setSaid,
          begun: (token, sent) => {
            const offered = bytesOf(sent);
            const dots = runDots(agent, cameNow(tool), how, offered);
            const weights = new Map(sent.map((file) => [file.id!, file.bytes]));
            drain.begin({ agent, way: how, offered, dots, token, weights });
          },
        });
        if (end.status === "scan") {
          setPastItsDay(true);
          toast.style = Toast.Style.Failure;
          toast.title = "Scan again first";
          toast.message = "Mint's last Scan is more than a day old.";
          toast.primaryAction = { title: "Open Free Disk", onAction: () => openCommand("mint-scan", "Free Disk") };
          return undefined;
        }
        if (end.status !== "ran") {
          const reason = end.status === "kept" ? (end.reason ?? "Nothing left to clean here") : GOING;
          toast.style = end.status === "kept" && end.reason ? Toast.Style.Failure : Toast.Style.Success;
          toast.title = reason;
          return undefined;
        }
        const { outcome, sent } = end;
        const went = new Set(outcome.done);
        const moved = sent.filter((file) => went.has(file.id!));
        // Mint's receipt counts the worktree without the build output that went with it.
        const done = how === "trash" ? moved.map((file) => withInside(agent, file)) : moved;
        const bytes = how === "trash" ? bytesOf(done) : outcome.receipt.bytes;
        await drain.end(bytes, bytesOf(moved) / Math.max(1, bytesOf(sent)));
        if (outcome.held) {
          await toast.hide();
          wall.held(outcome.heldBytes);
        } else {
          toast.style = outcome.problem ? Toast.Style.Failure : Toast.Style.Success;
          toast.title = endedTitle(how, bytes, outcome.problem);
          toast.message = outcome.problem ?? (how === "clean" ? undefined : "Delete it there to get the space");
        }
        return { way: how, bytes, done, whole: done.length === sent.length };
      } catch (error) {
        await failed(toast, error, asked);
        return undefined;
      }
    });

  /**
   * What this page moved to the Trash, deleted from it: all of the tool's, or only `one`, the line it was pressed on. Mint
   * lists it in its own window and asks once more.
   */
  const deleteFromTrash = (tool: string, one?: AgentFile) =>
    run(tool, async (agent) => {
      const moved = cameNow(tool).trash;
      const files = one ? moved.filter((file) => file === one) : moved;
      if (!files.length) return undefined;
      if (!hasCapability(version, NATIVE_APPROVAL_CAPABILITY)) {
        await open(trashFolder());
        return undefined;
      }
      const toast = await showToast({ style: Toast.Style.Animated, title: "Looking in the Trash…" });
      let look: Awaited<ReturnType<typeof lookInTrash>>;
      try {
        look = await lookInTrash(cli!, moved, files);
      } catch (error) {
        await failed(toast, error, bytesOf(files));
        return undefined;
      }
      if (!look.found.length) {
        // Emptied in Finder, put back, or one of several alike: the person sees for themself.
        toast.style = Toast.Style.Failure;
        toast.title = "Not found in the Trash";
        toast.message = "It may be deleted or put back already.";
        toast.primaryAction = { title: "Open the Trash", onAction: () => void open(trashFolder()) };
        setCame((all) => {
          const came = all[tool] ?? NOTHING_CAME;
          return { ...all, [tool]: { ...came, trash: came.trash.filter((file) => !files.includes(file)) } };
        });
        return undefined;
      }
      await toast.hide();
      const items = look.found.map(({ item }) => item);
      const result = await runConfirmedInMint<TrashRemoval>(
        cli!,
        {
          action: "disk.trash.remove",
          sessionID: look.sessionID,
          itemIDs: items.map((item) => item.id),
          permanent: true,
        },
        {
          done: (gone) => `${formatCompact(gone.physicallyReclaimedBytes ?? gone.processedBytes ?? 0)} back`,
          failed: "Not deleted from the Trash",
          comesBack: true,
          kept: (gone) =>
            keptSizes(
              gone.failures,
              items,
              (item) => [item.path, item.name],
              (item) => item.bytes,
            ),
        },
        wall,
      );
      if (!result) return undefined;
      const refused = new Set((result.failures ?? []).map((failure) => failure.name));
      const done = look.found.filter(({ item }) => !refused.has(item.name)).map(({ file }) => file);
      const bytes = result.physicallyReclaimedBytes ?? result.processedBytes ?? 0;
      const offered = bytesOf(files);
      drain.begin({ agent, way: "delete", offered, dots: runDots(agent, cameNow(tool), "delete", offered) });
      await drain.end(bytes, bytesOf(done) / Math.max(1, offered));
      return { way: "delete", bytes, done, whole: done.length === files.length };
    });

  const ask = async () => {
    if (!cli || asking || busyNow.current) return;
    setAsking(true);
    try {
      const saved = await askSaved(cli);
      if (saved.available === false) setPastItsDay(true);
      else setSaid(saidOf(saved));
    } catch {
      // The rows stay as the Scan listed them; ↵ asks again before anything goes.
    } finally {
      setAsking(false);
    }
  };

  const [feed] = useState(() => createFeed<AgentsPage>({ ...EMPTY_PAGE, installed: Boolean(cli) }));
  const running = busy ? { tool: busy, motion: draining?.motion } : undefined;
  useEffect(() => feed.set({ agents, came, ticks, said, asking, scanOld, installed: Boolean(cli), running }));
  const acts = useRef<AgentsActs>(undefined as unknown as AgentsActs);
  acts.current = {
    optimize,
    clean: (tool) => clear(tool, "clean"),
    trash: (tool) => clear(tool, "trash"),
    deleteFromTrash,
    tick: (changes) => setTicks((all) => new Map([...all, ...changes])),
    ask,
    open: (command, bucket) =>
      openCommand(command, command === "mint-scan" ? "Free Disk" : "AI Conversations", bucket ? { bucket } : undefined),
    openTrash: () => void open(trashFolder()),
  };
  const [openFiles] = useState(() => (tool: string) => push(<AgentFiles tool={tool} feed={feed} acts={acts} />));

  if (!read || !answer) {
    const measuring = still ? STATUS_WORDS.still : "Measuring…";
    return (
      <List
        isLoading={fresh.loading}
        isShowingDetail={fresh.loading}
        searchBarPlaceholder={fresh.loading ? measuring : "AI tools on this Mac"}
      >
        {fresh.loading ? (
          <AskingMintRow
            title={measuring}
            detail={still ? STILL_MEASURING : "Adding up what each AI tool keeps on this Mac…"}
          />
        ) : (
          <List.EmptyView
            icon={Icon.HardDrive}
            title={STATUS_WORDS.agents}
            description={`${STATUS_WORDS.busy} Press ↵ to measure again.`}
            actions={
              <ActionPanel>
                <Action title="Measure Again" icon={Icon.ArrowClockwise} onAction={() => fresh.read()} />
              </ActionPanel>
            }
          />
        )}
      </List>
    );
  }

  const total = agentsTotal(agents);
  // The colours of the rows in one figure, else how the tools grew.
  const subtitle = readyLeads(total.ready, total.yours, total.bytes)
    ? `${formatCompact(total.ready)} can come back`
    : isWorth(total.yours)
      ? `${formatCompact(total.yours)} is up to you`
      : total.grew !== undefined && isWorth(total.grew) && answer.weekFrom !== undefined
        ? `grew ${formatCompact(total.grew)} ${windowWords(answer.weekFrom, answer.at)}`
        : undefined;
  const sections = [
    { kind: "agent" as const, title: "On this Mac", subtitle },
    { kind: "models" as const, title: "Local models", subtitle: undefined },
  ];
  return (
    <List
      isLoading={fresh.loading || Boolean(busy)}
      isShowingDetail={agents.length > 0}
      searchBarPlaceholder={toolsLine(total.bytes, agents.length)}
      selectedItemId={opens && agents.some((agent) => agent.tool === opens) ? opens : undefined}
    >
      {agents.length ? (
        sections.map(({ kind, title, subtitle }) => (
          <List.Section key={kind} title={title} subtitle={subtitle}>
            {agents
              .filter((agent) => agent.kind === kind)
              .map((agent) => (
                <AgentRow
                  key={agent.tool}
                  agent={agent}
                  came={came[agent.tool]}
                  motion={draining?.tool === agent.tool ? draining.motion : undefined}
                  looking={looking?.tool === agent.tool ? looking : undefined}
                  busy={Boolean(busy)}
                  cleans={cleanTitle(chosenFiles(agent, "safeToClean", ticks))}
                  offerAt={answer.offerAt}
                  scanAt={scanAt}
                  scanOld={scanOld}
                  installed={Boolean(cli)}
                  onInstall={onInstall}
                  onFiles={openFiles}
                  onRefresh={fresh.read}
                  acts={acts}
                />
              ))}
          </List.Section>
        ))
      ) : (
        <NoAgents onInstall={onInstall} />
      )}
    </List>
  );
}

const EMPTY_PAGE: AgentsPage = {
  agents: [],
  came: {},
  ticks: new Map(),
  said: new Map(),
  asking: false,
  scanOld: false,
  installed: false,
};
const LOOKING = "Looking for what can come back…";
const GOING = "Already on its way back";
const bytesOf = (files: AgentFile[]): number => files.reduce((sum, file) => sum + file.bytes, 0);
/** The ticked rows of one group. A line that stands for several has no row of its own to send. */
const chosenFiles = (agent: Agent, way: AgentFile["way"], ticks: Ticks): AgentFile[] =>
  agent.files.filter((file) => file.way === way && isChosen(file, ticks));

/** Free Disk's own question before anything is deleted. */
async function confirmed(files: AgentFile[]): Promise<boolean> {
  const entries = files.map(({ id, title, path, bytes }) => ({ id: id!, ids: [id!], title, path, bytes }));
  const question = planQuestion([{ key: "safeToClean", how: "clean", entries, bytes: bytesOf(files) }]);
  if (!question) return true;
  return confirmAlert({
    icon: Icon.Trash,
    title: question.title,
    message: question.message,
    primaryAction: { title: question.confirm, style: Alert.ActionStyle.Destructive },
  });
}

/** A tool that is an app or lives in one, when that app is not here; the others are command lines. */
const TOOL_ICONS: Record<string, Icon> = {
  claudeDesktop: Icon.AppWindow,
  chatGPTDesktop: Icon.AppWindow,
  cursor: Icon.Code,
  windsurf: Icon.Code,
  kiro: Icon.Code,
  vsCodeAIExtensions: Icon.Plug,
  continueDev: Icon.Plug,
};

/** The search field: "6 GB in 6 AI tools". */
const toolsLine = (bytes: number, count: number): string =>
  count ? `${formatCompact(bytes)} in ${count === 1 ? "1 AI tool" : `${count} AI tools`}` : "AI tools on this Mac";

function NoAgents({ onInstall }: { onInstall?: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Stars}
      title="No AI tools here yet"
      description="Claude Code, Codex, Cursor and others show up once you use them."
      actions={
        <ActionPanel>
          {onInstall ? (
            <Action title="Install Mint" icon={Icon.Download} onAction={onInstall} />
          ) : (
            <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
          )}
        </ActionPanel>
      }
    />
  );
}

/** What the small dots of a row stand for: "Optimizable 5.8 GB · Yours 1.9 GB". */
function waysTooltip(agent: Agent): string {
  const ways = waysShown(agent);
  return waysPresent(agent)
    .map((way) => `${GROUPS.find((group) => group.key === way)!.title} ${formatCompact(ways[way])}`)
    .join(" · ");
}
/** The dots' room beside a row's size. */
const DOTS_ROOM = 24;

type RowProps = {
  agent: Agent;
  came?: Came;
  motion?: Motion;
  looking?: Looking;
  busy: boolean;
  /** What ↵ calls cleaning its ticked rows; none when every one is left out. */
  cleans?: string;
  offerAt?: number;
  scanAt?: number;
  scanOld: boolean;
  installed: boolean;
  onInstall?: () => void;
  onFiles: (tool: string) => void;
  onRefresh: () => void;
  acts: { current: AgentsActs };
};

/** One tool. Drawn again only when something of its own changed: a run redraws its row eight times a second. */
const AgentRow = memo(function AgentRow(props: RowProps) {
  const { agent, came, motion, looking, busy, offerAt, scanOld, installed, onInstall, onFiles, onRefresh, acts } =
    props;
  const { tool } = agent;
  const app = appFor(agent.title);
  const ways = installed ? waysPresent(agent) : [];
  const size = formatCompact(
    agent.bytes - (motion && motion.way !== "trash" && motion.way !== "delete" ? takenBytes(motion) : 0),
  );
  const step = nextStep(agent, { came, cleans: props.cleans !== undefined, offerAt, scanOld });
  const finder = agent.folder ? <Action.ShowInFinder path={agent.folder} /> : null;
  return (
    <List.Item
      id={tool}
      icon={app ? { fileIcon: app } : agent.kind === "models" ? Icon.MemoryChip : (TOOL_ICONS[tool] ?? Icon.Terminal)}
      title={agent.title}
      accessories={[
        ...(motion || looking
          ? [{ icon: Icon.CircleProgress, tooltip: looking ? LOOKING : "On its way back" }]
          : ways.length && rowFits(agent.title, size, DOTS_ROOM)
            ? [{ icon: { source: wayDotsIcon(ways, appearanceNow()) }, tooltip: waysTooltip(agent) }]
            : []),
        { text: size },
      ]}
      detail={<AgentDetail {...props} />}
      actions={
        <ActionPanel>
          {onInstall ? (
            <Action title="Install Mint to Get Space Back" icon={Icon.Download} onAction={onInstall} />
          ) : busy ? (
            // ↵ pressed twice stays here: the pane and the toast say how it goes.
            <Action title={looking ? "Looking…" : "On Its Way…"} icon={Icon.CircleProgress} />
          ) : (
            <StepAction step={step} {...props} />
          )}
          {finder}
          {/* Always here, also where ↵ opens the same list: ⌘T is the key for it on every tool. */}
          <Action
            title={agent.files.length ? "Choose Files" : "See Files"}
            icon={Icon.List}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={() => onFiles(tool)}
          />
          {installed && TALK_TOOLS.has(tool) ? (
            <Action
              title="Open AI Conversations"
              icon={Icon.SpeechBubble}
              onAction={() => acts.current.open("mint-conversations")}
            />
          ) : null}
          {installed ? (
            <Action
              title="Open Free Disk"
              icon={Icon.HardDrive}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={() => acts.current.open("mint-scan")}
            />
          ) : null}
          {installed && !busy && offerAt !== undefined ? (
            <Action
              title="Look Again"
              icon={Icon.MagnifyingGlass}
              shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
              onAction={() => acts.current.optimize(tool, true)}
            />
          ) : null}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRefresh}
          />
          {installed ? (
            <Action
              title="Open Mint"
              icon={Icon.AppWindow}
              shortcut={Keyboard.Shortcut.Common.Open}
              onAction={() => openMint()}
            />
          ) : null}
        </ActionPanel>
      }
    />
  );
});

/** ↵: the next thing that gets this tool's space back. */
function StepAction({ step, agent, cleans, onFiles, acts }: RowProps & { step: NextStep }) {
  const { tool, title } = agent;
  const act = acts.current;
  if (step === "optimize")
    return <Action title={`Optimize ${title}`} icon={Icon.Stars} onAction={() => acts.current.optimize(tool)} />;
  if (step === "clean")
    return (
      <Action
        title={`${cleans}…`}
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={() => acts.current.clean(tool)}
      />
    );
  if (step === "scan")
    return <Action title="Scan Again in Free Disk" icon={Icon.ArrowClockwise} onAction={() => act.open("mint-scan")} />;
  if (step === "delete")
    return (
      <Action
        title="Delete from Trash…"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={() => acts.current.deleteFromTrash(tool)}
      />
    );
  if (step === "look")
    return (
      <Action
        title={isWorth(agent.safe) ? "See What Else Can Come Back" : "See What Can Come Back"}
        icon={Icon.MagnifyingGlass}
        onAction={() => acts.current.optimize(tool, true)}
      />
    );
  return (
    <Action
      title={step === "choose" ? "Choose What Goes" : "See What It Keeps"}
      icon={Icon.List}
      onAction={() => onFiles(tool)}
    />
  );
}

/** A look's share done, forecast from the last ones, moving only while it runs. */
function useLookShare(looking: Looking | undefined): number | undefined {
  const [, beat] = useState(0);
  useEffect(() => {
    if (!looking) return;
    const timer = setInterval(() => beat((count) => count + 1), LOOK_BEAT_MS);
    return () => clearInterval(timer);
  }, [looking?.token]);
  if (!looking) return undefined;
  return scanEstimatedFraction((Date.now() - looking.startedAt) / 1000, expectedDuration(OPTIMIZE_KEY));
}

function AgentDetail({ agent, came, motion, looking, offerAt, scanAt, scanOld, installed }: RowProps) {
  const share = useLookShare(looking);
  const rows = isWorth(agent.safe) || isWorth(agent.yours);
  // Only what changes what the person can do: an old Scan, or no Mint to ask.
  const note = !installed
    ? "Mint shows what can come back, with nothing deleted."
    : scanOld && rows && scanAt !== undefined
      ? `Last Scan ${scannedAgo(scanAt)}. Scan again before you clean.`
      : isStaleOffer(offerAt, Date.now())
        ? `Last Scan ${scannedAgo(offerAt!)}.`
        : undefined;
  const pane = agentFieldSVG(
    agentPane(agent, { appearance: appearanceNow(), size: formatCompact, came, motion, looking: share, offerAt, note }),
  );
  return (
    <List.Item.Detail
      markdown={markdownImage(pane.svg, PANE_WIDTH, pane.height, `${agent.title}: ${formatCompact(agent.bytes)}`)}
    />
  );
}
