import { Action, ActionPanel, Color, Icon, Keyboard, LaunchType, List, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { keptAgents, readAgentsPatiently } from "./agents-read";
import { appearanceNow } from "./appearance";
import { AskingMintRow } from "./asking-mint";
import { DiskCareToggle, LockedCareAction, careTag, useCareWrite } from "./care-actions";
import { byItselfPicture, idleAppPicture, memoryPicture, weekPicture } from "./insights-figures";
import { afterGetBack, careDay, memoryNow, weeksOf } from "./insights-model";
import type { Way } from "./insights-model";
import { readCareRuns, readMemoryRecord, readReady } from "./insights-read";
import { diskRows } from "./mint-care";
import type { DiskBucket } from "./mint-care";
import { escapeMarkdown, formatCompact, openMint, plural, ranOutOfTime, runMintSurface } from "./mint-cli";
import type { MintCLIVersion } from "./mint-cli";
import { getBackSpace } from "./mint-get-back-space";
import type { GetBackEnd } from "./mint-get-back-space";
import { PILE_COLORS, STATUS_WORDS, STILL_MEASURING, statusPlaceholder } from "./mint-model";
import type { AutoCareJSON } from "./mint-model";
import { pilesOf } from "./mint-panes";
import type { MemoryScan } from "./mint-panes";
import { MissingMint } from "./missing-mint";
import { usePlanWall } from "./plan-wall";
import { sayReadFailed } from "./read-failed";
import { useMintChanges } from "./use-mint-changes";
import { useMintCLI } from "./use-mint-cli";

export default function Command() {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <Insights cli={resolution.path} version={resolution.version} />;
}

const WAY_OF: Record<DiskBucket, Way> = { optimizable: "smaller", rebuildable: "again", clutter: "yours" };
/** Rows of one kind listed; AI Agents and Free Memory list the rest. */
const TOOLS_LISTED = 6;
const APPS_LISTED = 5;
/** An amount worth a row of its own in memory: 50 MB, as Free Memory's own total. */
const HELD = 5e7;

async function openCommand(name: string, title: string, context?: Record<string, string>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    // Raycast refuses when that command is turned off in its settings.
    await showFailureToast(error, { title: `${title} did not open` });
  }
}

/**
 * What this Mac shows, one row for each thing there is a step on, its amount on the button (Yukun, 2026-12-30: "让用户一定
 * 能 take action", then "左 1/3 可以进行一些…更细节的 granular 的一些操作"): the space that is ready, Auto Care group by group,
 * each AI tool that grew this week, and each idle app. Opening it starts no Scan: Mint's hourly Scan and its own records
 * are read. ⌘↵ only ever opens a page.
 */
function Insights({ cli, version }: { cli: string; version: MintCLIVersion }) {
  const [running, setRunning] = useState(false);
  // How ↵ ended here, shown in its row until Mint has looked again; the plan page where the free week stopped it.
  const [ended, setEnded] = useState<GetBackEnd | undefined>();
  const wall = usePlanWall(cli);
  const appearance = appearanceNow();

  const care = usePromise(readCareRuns);
  const end = useRef<AbortController>(undefined);
  const ready = usePromise(async (path: string) => readReady(path, version, end.current?.signal), [cli], {
    abortable: end,
  });
  // A read that fails says so, as in Mac Status: one toast for the opening, and a row with its own ↵ where it has nothing
  // to show (Raycast's review of #36375). What was kept from before stays.
  const told = useRef(false);
  /** One press for every part: what stopped one read mostly stopped the others too (the VM walk of 2027-01-01). */
  const readAgain = () => {
    told.current = false;
    ready.revalidate();
    plans.revalidate();
    agents.revalidate();
    memory.revalidate();
  };
  const failed = (couldNot: string) => (failure: Error) => {
    if (told.current) return;
    told.current = true;
    void sayReadFailed(failure, couldNot, readAgain);
  };
  const plans = useCachedPromise(
    async (path: string) => runMintSurface<AutoCareJSON>(path, { action: "autocare.list" }, 60_000),
    [cli],
    { keepPreviousData: true, onError: failed(STATUS_WORDS.care) },
  );
  const [before] = useState(() => keptAgents(true)?.answer);
  // The first wait was not enough, and the disk is being asked again by itself.
  const [still, setStill] = useState(false);
  const agentsEnd = useRef<AbortController>(undefined);
  const agents = usePromise(
    async () => {
      setStill(false);
      const read = await readAgentsPatiently({
        signal: agentsEnd.current?.signal,
        onStill: () => setStill(true),
      });
      // The disk did not answer in all that time and Mint has no record of the tools: nothing to list, and no error of its own.
      if (!read) throw new Error(STATUS_WORDS.busy);
      return read.answer;
    },
    [],
    { abortable: agentsEnd, onError: failed(STATUS_WORDS.agents) },
  );
  const record = usePromise(async () => readMemoryRecord());
  const memory = usePromise(
    async (path: string) => runMintSurface<MemoryScan>(path, { action: "memory.scan" }, 60_000),
    [cli],
    { onError: failed(STATUS_WORDS.memory) },
  );
  const { write, busy } = useCareWrite(cli, () => plans.revalidate());
  const readDisk = () => {
    care.revalidate();
    ready.revalidate();
  };
  useMintChanges(running || ready.isLoading, readDisk);

  const now = Date.now();
  const runs = care.data ?? [];
  const day = careDay(runs, now);
  // Two amounts, never one sum (Yukun, 2026-12-30: "只拿不删的"): ↵ takes the first at once, deleting nothing; what apps
  // make again has a row of its own, and its ↵ opens Free Disk's list of it.
  const { again, againAt } = ready.data ?? {};
  const { smaller, at, back, held } = afterGetBack(ready.data ?? {}, ended);
  const locked = plans.data?.automationAllowed === false;
  // Yours has no rule until the person names its types, in Mint: its row is here once it has one that is on.
  const groups = diskRows(plans.data).filter((row) => row.bucket !== "clutter" || row.on);
  const weeks = weeksOf(agents.data ?? before).slice(0, TOOLS_LISTED);
  const inMemory = memoryNow(memory.data, pilesOf(memory.data));
  const idle = inMemory?.idle;
  const apps = (idle?.apps ?? []).filter((app) => app.bytes >= HELD);
  const careFailed = statusPlaceholder("care", plans, ranOutOfTime(plans.error));
  const agentsFailed = before ? undefined : statusPlaceholder("agents", agents, ranOutOfTime(agents.error));
  const measuring = still && agents.isLoading && !agents.data && !before;
  const memoryFailed = statusPlaceholder("memory", memory, ranOutOfTime(memory.error));

  const getBack = async () => {
    if (running) return;
    setRunning(true);
    try {
      const end = await getBackSpace();
      if (end) setEnded(end);
      if (end?.held) wall.held(end.left);
    } finally {
      setRunning(false);
      readDisk();
      agents.revalidate();
    }
  };
  const openFreeDisk = (
    <Action title="Open Free Disk" icon={Icon.HardDrive} onAction={() => openCommand("mint-scan", "Free Disk")} />
  );
  const getBackNow =
    running || smaller === 0 ? null : held ? (
      // The week is used up, and Mint would refuse the same press again after another look.
      <Action title="Go Unlimited" icon={Icon.Bolt} onAction={() => wall.held(smaller)} />
    ) : (
      <Action
        title={smaller ? `Get Back ${formatCompact(smaller)}` : "Get Back Space"}
        icon={Icon.Bolt}
        onAction={getBack}
      />
    );
  const cleanNow = again ? (
    <Action
      title={`Clean ${formatCompact(again)}…`}
      icon={Icon.HardDrive}
      onAction={() => openCommand("mint-scan", "Free Disk", { bucket: "safeToClean" })}
    />
  ) : null;
  // Auto Care already on: ↵ does now what it does by itself, and never turns it off (Yukun, 2026-12-30: "可以直接点击
  // '拿回'"). The switch is in ⌘K, past ⌘↵, which opens Free Disk.
  const nowOf: Partial<Record<DiskBucket, typeof cleanNow>> = { optimizable: getBackNow, rebuildable: cleanNow };
  const openAgents = (title: string, icon: Icon, tool?: string) => (
    <Action
      title={title}
      icon={icon}
      onAction={() => openCommand("mint-agents", "AI Agents", tool ? { tool } : undefined)}
    />
  );
  const openMemory = (title: string, app?: string) => (
    <Action
      title={title}
      icon={Icon.MemoryChip}
      onAction={() => openCommand("mint-memory", "Free Memory", app ? { app } : undefined)}
    />
  );
  const mint = <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />;
  /** In place of the rows a read did not bring: what happened, and ↵ asks again. No tag beside it: the title needs the width. */
  const failedRow = (id: string, failure: { title: string; text: string }) => (
    <List.Item
      id={id}
      icon={{ source: Icon.Warning, tintColor: Color.SecondaryText }}
      title={failure.title}
      detail={<List.Item.Detail markdown={`## ${failure.title}\n\n${escapeMarkdown(failure.text)}`} />}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={readAgain}
          />
          {mint}
        </ActionPanel>
      }
    />
  );

  return (
    <List
      isShowingDetail
      searchBarPlaceholder="Search what came back, AI tools and apps…"
      isLoading={running || busy || care.isLoading || ready.isLoading || agents.isLoading || memory.isLoading}
    >
      <List.Section title="Ready now">
        <List.Item
          id="ready"
          icon={{ source: Icon.Bolt, tintColor: "#3DDC84" }}
          title={running ? "Getting It Back…" : "Optimizable"}
          accessories={[{ text: smaller !== undefined ? formatCompact(smaller) : ready.isLoading ? "…" : "—" }]}
          detail={
            <List.Item.Detail
              markdown={byItselfPicture({
                care: day,
                ready: { way: "smaller", bytes: smaller, at, back, reading: ready.isLoading },
                appearance,
                now,
              })}
            />
          }
          actions={
            <ActionPanel>
              {/* Nothing to get back at this Scan: Free Disk is where the next one is started. */}
              {getBackNow}
              {openFreeDisk}
              {mint}
            </ActionPanel>
          }
        />
        {again ? (
          <List.Item
            id="ready-again"
            icon={{ source: Icon.Bolt, tintColor: "#62A3FF" }}
            title="Safe to clean"
            accessories={[{ text: formatCompact(again) }]}
            detail={
              <List.Item.Detail
                markdown={byItselfPicture({
                  care: careDay(
                    runs.filter((run) => run.way === "again"),
                    now,
                  ),
                  ready: { way: "again", bytes: again, at: againAt },
                  appearance,
                  now,
                })}
              />
            }
            actions={
              <ActionPanel>
                {cleanNow}
                {mint}
              </ActionPanel>
            }
          />
        ) : null}
      </List.Section>
      <List.Section
        title="By itself"
        subtitle={
          day.bytes > 0 ? `${formatCompact(day.bytes)} in ${day.days === 1 ? "24 hours" : "7 days"}` : undefined
        }
      >
        {careFailed ? failedRow("care-failed", careFailed) : null}
        {(careFailed ? [] : groups).map((row) => (
          <List.Item
            key={row.bucket}
            id={row.bucket}
            icon={Icon.Clock}
            title={row.title}
            accessories={plans.data ? [careTag(row.on ? "Auto" : "Off", row.on)] : undefined}
            detail={
              <List.Item.Detail
                markdown={byItselfPicture({
                  care: careDay(
                    runs.filter((run) => run.way === WAY_OF[row.bucket]),
                    now,
                  ),
                  group: { way: WAY_OF[row.bucket], on: plans.data ? row.on : undefined },
                  appearance,
                  now,
                })}
              />
            }
            actions={
              <ActionPanel>
                {plans.data && !locked && row.on ? (
                  <>
                    {nowOf[row.bucket]}
                    {openFreeDisk}
                    {mint}
                  </>
                ) : null}
                {!plans.data ? null : locked ? (
                  <LockedCareAction cli={cli} version={version} />
                ) : (
                  <DiskCareToggle row={row} write={write} locked={false} />
                )}
                {plans.data && !locked && row.on ? null : (
                  <>
                    {openFreeDisk}
                    {mint}
                  </>
                )}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Added this week" subtitle="AI tools">
        {agentsFailed ? failedRow("agents-failed", agentsFailed) : null}
        {measuring ? <AskingMintRow title={STATUS_WORDS.still} detail={STILL_MEASURING} /> : null}
        {weeks.map((week) => (
          <List.Item
            key={week.tool}
            id={`week-${week.tool}`}
            icon={Icon.BarChart}
            title={week.title}
            accessories={[{ text: `+${formatCompact(week.added)}` }]}
            detail={<List.Item.Detail markdown={weekPicture(week, appearance)} />}
            actions={
              <ActionPanel>
                {week.ready
                  ? openAgents(
                      `${week.ready.way === "smaller" ? "Optimize" : "Clean"} ${week.title}, ${formatCompact(week.ready.bytes)}…`,
                      Icon.Bolt,
                      week.tool,
                    )
                  : openAgents(`Open ${week.title}`, Icon.ArrowRight, week.tool)}
                {mint}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      {inMemory || record.data || memoryFailed ? (
        <List.Section
          title="Memory"
          subtitle={inMemory ? `${Math.round((inMemory.used / inMemory.total) * 100)}% in use` : undefined}
        >
          {memoryFailed ? failedRow("memory-failed", memoryFailed) : null}
          <List.Item
            id="memory"
            icon={{ source: Icon.MemoryChip, tintColor: PILE_COLORS.idle }}
            title={idle && idle.bytes >= HELD ? "All Idle Apps" : "Memory"}
            accessories={idle && idle.bytes >= HELD ? [{ text: formatCompact(idle.bytes) }] : undefined}
            detail={
              <List.Item.Detail
                markdown={memoryPicture({
                  days: record.data?.days ?? [],
                  memory: inMemory,
                  watches: record.data?.watches ?? false,
                  appearance,
                })}
              />
            }
            actions={
              <ActionPanel>
                {openMemory(
                  idle && idle.apps.length > 0 && idle.bytes >= HELD
                    ? `Quit ${plural(idle.apps.length, "Idle App")}, Free ${formatCompact(idle.bytes)}…`
                    : "Open Free Memory",
                )}
                {mint}
              </ActionPanel>
            }
          />
          {inMemory && apps.length > 1
            ? apps.slice(0, APPS_LISTED).map((app) => (
                <List.Item
                  key={app.id}
                  id={`app-${app.id}`}
                  icon={{ source: Icon.Dot, tintColor: PILE_COLORS.idle }}
                  title={app.name}
                  accessories={[{ text: formatCompact(app.bytes) }]}
                  detail={<List.Item.Detail markdown={idleAppPicture(app, inMemory, appearance)} />}
                  actions={
                    <ActionPanel>
                      {openMemory(`Quit ${app.name}, Free ${formatCompact(app.bytes)}…`, app.id)}
                      {mint}
                    </ActionPanel>
                  }
                />
              ))
            : null}
        </List.Section>
      ) : null}
    </List>
  );
}
