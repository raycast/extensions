import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Image,
  Keyboard,
  LaunchType,
  List,
  environment,
  launchCommand,
  useNavigation,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { useRef, useState } from "react";
import { formatCompact, formatSignedCompact, openMint, runMintSurface, shortPath } from "./mint-cli";
import {
  AtlasHistoryLine,
  Grower,
  GrowthView,
  growers,
  parseAtlasHistory,
  usedSeries,
  windowStartIndex,
} from "./mint-model";
import { PANE_WIDTH, accent, markdownImage, trendSVG } from "./mint-visuals";
import { MissingMint } from "./missing-mint";
import { AskingMintRow } from "./asking-mint";
import { useMintCLI } from "./use-mint-cli";
import { BLURBS } from "./free-disk-panes";
import { emptyBucket } from "./mint-panes";
import type { DiskScan } from "./mint-panes";
import { lastScanStamp } from "./mint-saved";
import { keepSaved, readKeptSaved } from "./recent-store";
import { readFolderHistory } from "./growth-history";
import {
  GROWTH_ORDER,
  STEADY_BYTES,
  atlasEntries,
  bucketSubtitle,
  changeWords,
  growthMenu,
  moreOf,
  rowsFromLastScan,
  rowsFromSaved,
  windowWords,
} from "./growth-parts";
import type { GrowthBucket, GrowthIndex, GrowthKey, GrowthModel, GrowthPart } from "./growth-parts";
import { growthNotice, loadGrowth } from "./growth-load";
import type { GrowthLoad } from "./growth-load";
import { keepGrowth, readKeptGrowth } from "./growth-store";

const WINDOW_DAYS = 7;
const SUPPORT = join(homedir(), "Library", "Application Support", "Mint");

type Growth = { lines: AtlasHistoryLine[]; paths: Record<string, string[]> };
/** Mint's last Scan as `disk.saved` answers it, as Free Disk and Mac Status keep it. */
type SavedRows = { available: boolean; sections?: DiskScan["sections"]; stamp?: string };
type Filter = "all" | GrowthKey;
type Loaded = Exclude<GrowthLoad, { status: "ok" }> | { status: "ok"; model: GrowthModel; index: GrowthIndex };

/** Free Disk, at a group when asked; Raycast refuses when that command is turned off in its settings. */
async function openFreeDisk(context?: { bucket: string }): Promise<void> {
  try {
    await launchCommand({ name: "mint-scan", type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Free Disk" });
  }
}

export default function Command() {
  const { resolution, recheck } = useMintCLI();
  if (resolution.status !== "ready") return <MissingMint resolution={resolution} onRetry={recheck} />;
  return <DiskGrowth cli={resolution.path} />;
}

/**
 * Mint's records, read for this view (DZG-965): its folder history; its last Scan as `disk.saved` answers it (the
 * copy Free Disk keeps for the same `last-scan.json`, else asked once and kept the same way), else `last-scan.json`
 * read by its kinds; its disk map for owners. Nothing here changes anything in Mint.
 */
function growthSources(cli: string, signal?: AbortSignal) {
  return {
    history: () => readFolderHistory(join(SUPPORT, "folder-shape-history.jsonl"), { signal }),
    savedRows: async () => {
      const stamp = lastScanStamp();
      const kept = readKeptSaved<SavedRows>(stamp);
      if (kept?.available && kept.sections) return rowsFromSaved(kept);
      const answer = await runMintSurface<SavedRows>(cli, { action: "disk.saved" }, 30_000, signal);
      if (!answer.available || !answer.sections) return undefined;
      keepSaved(stamp, { ...answer, stamp });
      return rowsFromSaved(answer);
    },
    fileRows: async () => rowsFromLastScan(JSON.parse(await readFile(join(SUPPORT, "last-scan.json"), "utf8")))?.rows,
    atlas: async () => atlasEntries(JSON.parse(await readFile(join(SUPPORT, "volume-atlas-v2.json"), "utf8"))),
    home: homedir(),
  };
}

/**
 * What grew this week, in the bucket Mint's last Scan puts it in (Yukun, 2026-11-23: "左边你列成 optimizable、safe to
 * clean、yours，或者是说系统 … 然后右面再列出它的增长形状"). Left: a section per bucket in Free Disk's order with the parts
 * that grew; right: the selected part's line. The last answer is drawn at once, then Mint's records are read again.
 */
function DiskGrowth({ cli }: { cli: string }) {
  const [kept] = useState(() => readKeptGrowth());
  const [filter, setFilter] = useState<Filter>("all");
  const ended = useRef<AbortController | undefined>(undefined);
  const loading = useRef<Promise<Loaded> | undefined>(undefined);
  const growth = usePromise(
    async (path: string) => {
      const run = loadGrowth(growthSources(path, ended.current?.signal)) as Promise<Loaded>;
      loading.current = run;
      return run;
    },
    [cli],
    { abortable: ended, onData: (loaded) => (loaded.status === "ok" ? keepGrowth(loaded.model) : undefined) },
  );
  const loaded = growth.data;
  if (loaded && loaded.status !== "ok") return <ByApp notice={growthNotice(loaded)} />;
  const model = loaded?.status === "ok" ? loaded.model : kept;
  const index = loaded?.status === "ok" ? loaded.index : undefined;
  const indexed = () =>
    (loading.current ?? Promise.resolve(undefined)).then((value) => (value?.status === "ok" ? value.index : undefined));

  if (!model && growth.error) {
    return <ByApp notice={growthNotice({ status: "historyUnreadable", message: growth.error.message })} />;
  }
  const appearance = environment.appearance === "light" ? "light" : "dark";
  const shown = (model?.buckets ?? []).filter((bucket) => filter === "all" || bucket.key === filter);
  return (
    <List
      isLoading={growth.isLoading}
      isShowingDetail
      navigationTitle="Disk Growth"
      searchBarPlaceholder="Search what grew"
      searchBarAccessory={
        <List.Dropdown tooltip="Bucket" value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All buckets" value="all" />
          {growthMenu(model).map((bucket) => (
            <List.Dropdown.Item key={bucket.key} title={bucket.title} value={bucket.key} />
          ))}
        </List.Dropdown>
      }
    >
      {model ? (
        shown.map((bucket) => {
          // Every part that grew, largest first (Yukun, 2026-11-23: "list out 不同的文件，右边再显示趋势").
          const parts = bucket.parts;
          const more = moreOf(bucket);
          return (
            <List.Section key={bucket.key} title={bucket.title} subtitle={bucketSubtitle(bucket)}>
              {parts.length ? (
                parts.map((part) => (
                  <PartRow
                    key={`${bucket.key}:${part.path}`}
                    part={part}
                    bucket={bucket}
                    model={model}
                    appearance={appearance}
                    app={index?.appOf(part.path) ?? undefined}
                    indexed={indexed}
                  />
                ))
              ) : (
                <NothingGrew bucket={bucket} model={model} />
              )}
              {more ? (
                <List.Item
                  icon={{ source: Icon.Ellipsis, tintColor: bucket.color }}
                  title={`${more.count} more`}
                  accessories={[{ tag: { value: formatSignedCompact(more.change), color: bucket.color } }]}
                  detail={
                    <List.Item.Detail
                      markdown={`**${more.count} more** grew in ${bucket.title}, ${formatSignedCompact(more.change)} in all ${windowWords(model.windowStart, model.newestAt)}, each less than the ones above.`}
                    />
                  }
                  actions={
                    <ActionPanel>
                      {bucket.key === "keep" ? null : (
                        <Action
                          title="Clean in Free Disk"
                          icon={Icon.HardDrive}
                          onAction={() => openFreeDisk({ bucket: bucket.key })}
                        />
                      )}
                      <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
                    </ActionPanel>
                  }
                />
              ) : null}
            </List.Section>
          );
        })
      ) : growth.isLoading ? (
        // The first opening waits for Mint's last Scan (up to 30 s): it says so (the 11-12 rule, review 12-03 C-F15).
        <AskingMintRow
          title="Finding what grew…"
          detail="Sorting what grew into Optimizable, Safe to clean, Yours and Keep…"
        />
      ) : null}
    </List>
  );
}

function PartRow({
  part,
  bucket,
  model,
  appearance,
  app,
  indexed,
  inApp,
}: {
  part: GrowthPart;
  bucket: Pick<GrowthBucket, "key" | "title" | "color">;
  model: GrowthModel;
  appearance: "light" | "dark";
  app?: string;
  indexed: () => Promise<GrowthIndex | undefined>;
  inApp?: boolean;
}) {
  const { push } = useNavigation();
  const change = part.change;
  return (
    <List.Item
      icon={
        part.gone
          ? { source: Icon.Folder, tintColor: Color.SecondaryText }
          : ({ fileIcon: part.path } as Image.ImageLike)
      }
      title={part.title}
      subtitle={inApp ? undefined : part.subtitle}
      keywords={[part.subtitle ?? "", part.owner ?? "", shortPath(part.path)].filter(Boolean)}
      accessories={[
        change === null
          ? { text: formatCompact(part.now) }
          : Math.abs(change) < STEADY_BYTES && inApp
            ? { text: formatSignedCompact(change) }
            : { tag: { value: formatSignedCompact(change), color: bucket.color } },
      ]}
      detail={<PartDetail part={part} bucket={bucket} model={model} appearance={appearance} />}
      actions={
        <ActionPanel>
          {part.gone ? null : <Action.ShowInFinder path={part.path} />}
          {app && !inApp ? (
            <Action
              title={`Show All of ${app}`}
              icon={Icon.AppWindowGrid2x2}
              onAction={() => push(<AppParts app={app} model={model} indexed={indexed} />)}
            />
          ) : null}
          {bucket.key !== "keep" ? (
            <Action
              title="Clean in Free Disk"
              icon={Icon.HardDrive}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={() => openFreeDisk({ bucket: bucket.key })}
            />
          ) : null}
          <Action.CopyToClipboard title="Copy Path" content={part.path} shortcut={Keyboard.Shortcut.Common.Copy} />
          <Action
            title="Open Mint"
            icon={Icon.AppWindow}
            shortcut={{ modifiers: ["cmd"], key: "o" } as Keyboard.Shortcut}
            onAction={() => openMint()}
          />
        </ActionPanel>
      }
    />
  );
}

function PartDetail({
  part,
  bucket,
  model,
  appearance,
}: {
  part: GrowthPart;
  bucket: Pick<GrowthBucket, "key" | "title" | "color">;
  model: GrowthModel;
  appearance: "light" | "dark";
}) {
  const known = part.points.filter(([, bytes]) => bytes !== null);
  const markdown =
    part.change === null || known.length === 0
      ? `## ${formatCompact(part.now)}\n\nIts size today.`
      : (() => {
          const chart = trendSVG({
            appearance,
            value: formatCompact(part.now),
            change: changeWords(part.change, model.windowStart, model.newestAt),
            color: bucket.key === "keep" && part.title.startsWith("All of ") ? accent(appearance) : bucket.color,
            points: part.points.map(([at, bytes]) => ({ at, bytes })),
            windowStart: model.windowStart,
            windowLabel:
              windowWords(model.windowStart, model.newestAt) === "in 7 days"
                ? "7 days"
                : windowWords(model.windowStart, model.newestAt),
            format: formatCompact,
            startLabel: shortDate(part.points[0]?.[0]),
            endLabel: shortDate(part.points[part.points.length - 1]?.[0]),
          });
          return markdownImage(chart.svg, PANE_WIDTH, chart.height, part.title);
        })();
  return (
    <List.Item.Detail
      markdown={markdown}
      metadata={
        <List.Item.Detail.Metadata>
          {part.title.startsWith("All of ") ? null : (
            <List.Item.Detail.Metadata.TagList title="Bucket">
              <List.Item.Detail.Metadata.TagList.Item text={bucket.title} color={bucket.color} />
            </List.Item.Detail.Metadata.TagList>
          )}
          <List.Item.Detail.Metadata.Label title="Where" text={shortPath(part.path)} />
          {part.grewMost.length ? (
            <List.Item.Detail.Metadata.Label
              title={part.change !== null && part.change < 0 ? "Shrank most" : "Grew most"}
              text={part.grewMost.map((item) => `${item.title} ${formatSignedCompact(item.change)}`).join(" · ")}
            />
          ) : null}
          {part.pattern ? <List.Item.Detail.Metadata.Label title="Pattern" text={part.pattern} /> : null}
          {part.about ? <List.Item.Detail.Metadata.Label title="About" text={part.about} /> : null}
          {part.gone ? <List.Item.Detail.Metadata.Label title="Now" text="Gone since the last Scan" /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function NothingGrew({ bucket, model }: { bucket: GrowthBucket; model: GrowthModel }) {
  const since = windowWords(model.windowStart, model.newestAt);
  return (
    <List.Item
      icon={{ source: Icon.CheckCircle, tintColor: bucket.color }}
      title="Nothing grew"
      accessories={[{ text: "—" }]}
      detail={
        <List.Item.Detail
          markdown={`## Nothing grew in ${bucket.title}\n\nNothing here grew by ${formatCompact(STEADY_BYTES)} or more ${since}.\n\n${BLURBS[bucket.key]}`}
        />
      }
      actions={
        <ActionPanel>
          {bucket.key === "keep" ? null : (
            <Action
              title="Open Free Disk"
              icon={Icon.HardDrive}
              onAction={() => openFreeDisk({ bucket: bucket.key })}
            />
          )}
          <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
        </ActionPanel>
      }
    />
  );
}

/** One app part by part (⌘↵): every folder of it Mint records, in its bucket, and what Mint knows only the size of. */
function AppParts({
  app,
  model,
  indexed,
}: {
  app: string;
  model: GrowthModel;
  indexed: () => Promise<GrowthIndex | undefined>;
}) {
  const found = usePromise(async () => (await indexed())?.ownerParts(app));
  const appearance = environment.appearance === "light" ? "light" : "dark";
  const owned = found.data;
  const colorOf = (key: GrowthKey) =>
    model.buckets.find((bucket) => bucket.key === key) ?? { ...emptyBucket(key), key };
  return (
    <List isLoading={found.isLoading} isShowingDetail navigationTitle={app} searchBarPlaceholder={`Search ${app}…`}>
      {owned ? (
        <List.Section title={app} subtitle={formatCompact(owned.summary.now)}>
          <PartRow
            part={owned.summary}
            bucket={{ key: "keep", title: "Keep", color: accent(appearance) }}
            model={model}
            appearance={appearance}
            indexed={indexed}
            inApp
          />
        </List.Section>
      ) : null}
      {owned
        ? GROWTH_ORDER.map((key) => {
            const parts = owned.parts.filter((part) => part.bucket === key);
            if (!parts.length) return null;
            const bucket = colorOf(key);
            const moved = parts.reduce((sum, part) => sum + (part.change ?? 0), 0);
            return (
              <List.Section
                key={key}
                title={bucket.title}
                subtitle={
                  parts.some((part) => part.change !== null) && Math.abs(moved) >= STEADY_BYTES / 5
                    ? formatSignedCompact(moved)
                    : "about the same"
                }
              >
                {parts.map((part) => (
                  <PartRow
                    key={`${key}:${part.path}`}
                    part={part}
                    bucket={bucket}
                    model={model}
                    appearance={appearance}
                    indexed={indexed}
                    inApp
                  />
                ))}
              </List.Section>
            );
          })
        : null}
      {!found.isLoading && !owned ? (
        <List.EmptyView icon={Icon.AppWindowGrid2x2} title={`Nothing of ${app} is on record yet`} />
      ) : null}
    </List>
  );
}

/**
 * What is growing by app, from the history Mint keeps of its whole-disk map (the view before buckets): shown with a
 * first row that says what to do when the buckets cannot be drawn.
 */
function ByApp({ notice }: { notice: { title: string; description: string } }) {
  const [view, setView] = useState<GrowthView>("sources");
  const growth = usePromise(async () => {
    // No file yet is no history; any other failure is said as itself.
    const text = await readFile(join(SUPPORT, "volume-atlas-history.jsonl"), "utf8").catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return "";
      throw error;
    });
    return { lines: parseAtlasHistory(text), paths: await atlasPaths() } satisfies Growth;
  });
  const lines = growth.data?.lines ?? [];
  const rows = growers(lines, view, WINDOW_DAYS);
  const start = lines.length ? lines[windowStartIndex(lines, WINDOW_DAYS)] : undefined;
  const appearance = environment.appearance === "light" ? "light" : "dark";
  const color = accent(appearance);

  const sections: Array<{ title: string; rows: Grower[] }> = [
    { title: "Grew", rows: rows.filter((row) => (row.change ?? 0) >= STEADY_BYTES) },
    { title: "New among the largest", rows: rows.filter((row) => row.change === undefined && lines.length > 1) },
    { title: "Shrank", rows: rows.filter((row) => (row.change ?? 0) <= -STEADY_BYTES).reverse() },
    {
      title: "About the same",
      rows: rows.filter((row) => row.change !== undefined && Math.abs(row.change) < STEADY_BYTES),
    },
  ];

  const used = usedSeries(lines);
  const usedNow = lines[lines.length - 1]?.usedBytes;
  const usedBefore = start?.usedBytes;
  const usedChange =
    usedNow !== undefined && usedBefore !== undefined && lines.length > 1 ? usedNow - usedBefore : undefined;

  const picture = (title: string, now: number, change: number | undefined, series: Grower["series"]) => {
    const chart = trendSVG({
      appearance,
      value: formatCompact(now),
      change: changeText(change, start, lines.length > 1),
      color,
      points: series,
      windowStart: start ? Date.parse(start.date) : undefined,
      windowLabel: start
        ? sinceText(start.date) === "in 7 days"
          ? "7 days"
          : `since ${shortDate(Date.parse(start.date))}`
        : undefined,
      format: formatCompact,
      startLabel: shortDate(lines[0] ? Date.parse(lines[0].date) : undefined),
      endLabel: shortDate(lines.length ? Date.parse(lines[lines.length - 1].date) : undefined),
    });
    return markdownImage(chart.svg, PANE_WIDTH, chart.height, title);
  };

  const actionsFor = (row?: Grower) => (
    <ActionPanel>
      {row && view === "sources" && growth.data?.paths[row.key]?.length ? (
        <Action.ShowInFinder path={growth.data.paths[row.key][0]} />
      ) : null}
      {view === "vendors" ? (
        <Action
          title="Optimize in Free Disk"
          icon={Icon.Stars}
          onAction={() => openFreeDisk({ bucket: "optimizable" })}
        />
      ) : (
        <Action title="Open Free Disk" icon={Icon.HardDrive} onAction={() => openFreeDisk()} />
      )}
      <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
    </ActionPanel>
  );

  return (
    <List
      isLoading={growth.isLoading}
      isShowingDetail
      navigationTitle="Disk Growth"
      searchBarPlaceholder="Search what grew"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={view} onChange={(value) => setView(value as GrowthView)}>
          <List.Dropdown.Item title="Apps & Folders" value="sources" />
          <List.Dropdown.Item title="Categories" value="categories" />
          <List.Dropdown.Item title="AI Tools" value="vendors" />
        </List.Dropdown>
      }
    >
      <List.Section title="By bucket">
        <List.Item
          icon={Icon.Info}
          title={notice.title}
          detail={<List.Item.Detail markdown={`## ${notice.title}\n\n${notice.description}`} />}
          actions={
            <ActionPanel>
              <Action title="Open Free Disk" icon={Icon.HardDrive} onAction={() => openFreeDisk()} />
              <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
            </ActionPanel>
          }
        />
      </List.Section>
      {growth.error ? (
        <List.Section title="By app">
          <List.Item
            icon={Icon.Warning}
            title="Mint's disk history could not be read"
            detail={<List.Item.Detail markdown={growth.error.message} />}
            actions={actionsFor()}
          />
        </List.Section>
      ) : null}
      {usedNow !== undefined ? (
        <List.Section title="Whole disk">
          <List.Item
            icon={Icon.HardDrive}
            title="Used space"
            accessories={[
              { text: usedChange !== undefined ? formatSignedCompact(usedChange) : formatCompact(usedNow) },
            ]}
            detail={<List.Item.Detail markdown={picture("Used space", usedNow, usedChange, used)} />}
            actions={actionsFor()}
          />
        </List.Section>
      ) : null}
      {sections.map((section) =>
        section.rows.length ? (
          <List.Section key={section.title} title={section.title}>
            {section.rows.map((row) => (
              <List.Item
                key={`${view}:${row.key}`}
                icon={rowIcon(view, row, growth.data?.paths[row.key])}
                title={row.title}
                accessories={[
                  row.change === undefined
                    ? { tag: { value: "new", color: color } }
                    : {
                        text:
                          Math.abs(row.change) < STEADY_BYTES
                            ? formatCompact(row.now)
                            : formatSignedCompact(row.change),
                      },
                ]}
                detail={<List.Item.Detail markdown={picture(row.title, row.now, row.change, row.series)} />}
                actions={actionsFor(row)}
              />
            ))}
          </List.Section>
        ) : null,
      )}
    </List>
  );
}

/** Each label of the disk map with its paths, the app first (for its icon), then the largest. */
async function atlasPaths(): Promise<Record<string, string[]>> {
  try {
    const atlas = JSON.parse(await readFile(join(SUPPORT, "volume-atlas-v2.json"), "utf8")) as {
      buckets?: Array<{ entries?: Array<{ label?: string; path?: string; bytes?: number }> }>;
    };
    const byLabel: Record<string, Array<{ path: string; bytes: number }>> = {};
    for (const bucket of atlas.buckets ?? []) {
      for (const entry of bucket.entries ?? []) {
        if (!entry.label || !entry.path || !entry.path.startsWith("/")) continue;
        (byLabel[entry.label] ??= []).push({ path: entry.path, bytes: entry.bytes ?? 0 });
      }
    }
    return Object.fromEntries(
      Object.entries(byLabel).map(([label, entries]) => [
        label,
        entries.sort((a, b) => b.bytes - a.bytes).map((entry) => entry.path),
      ]),
    );
  } catch {
    return {};
  }
}

function rowIcon(view: GrowthView, row: Grower, paths: string[] | undefined): Image.ImageLike {
  if (view === "sources" && paths?.length) return { fileIcon: paths.find((path) => path.endsWith(".app")) ?? paths[0] };
  if (view === "vendors") return Icon.Stars;
  return Icon.Folder;
}

function changeText(change: number | undefined, start: AtlasHistoryLine | undefined, hasHistory: boolean): string {
  if (!hasHistory || !start) return "one map so far";
  const since = sinceText(start.date);
  if (change === undefined) return `not among the largest ${since}`;
  if (Math.abs(change) < STEADY_BYTES) return `about the same ${since}`;
  return `${formatSignedCompact(change)} ${since}`;
}

function sinceText(date: string): string {
  const days = Math.round((Date.now() - Date.parse(date)) / 86_400_000);
  return days >= 6 && days <= 8 ? "in 7 days" : `since ${shortDate(Date.parse(date))}`;
}

function shortDate(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(ms));
}
