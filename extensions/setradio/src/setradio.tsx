import { Action, ActionPanel, Alert, Color, confirmAlert, Detail, Icon, Image, Keyboard, List } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import {
  bigThumbnail,
  CliMissingError,
  formatDuration,
  INSTALL_HINT,
  NotRunningError,
  thumbnail,
  watchUrl,
} from "./lib/cli";
import {
  copiedSteerLink,
  copiedVideo,
  describeError,
  EMBER,
  openSetRadioApp,
  seedMessage,
  sr,
  titleOf,
  withToast,
} from "./lib/setradio";
import type { CurrentTrack, HistoryItem, QueueItem, Status, Track } from "./lib/types";

const POLL_MS = 5000;
const QUEUE_LIMIT = 50;
const HISTORY_LIMIT = 25;

type Kind = "now" | "queue" | "history";

/** Fire-and-forget actions: show failures as a toast instead of throwing. */
const safe = (p: Promise<unknown>) => p.catch((e: unknown) => showFailureToast(e, { title: describeError(e) }));

const thumb = (id: string): Image.ImageLike => ({ source: thumbnail(id), fallback: Icon.Music });
const itemId = (kind: Kind, id: string) => `${kind}:${id}`;

const shortcuts = {
  skip: { modifiers: ["cmd"], key: "arrowRight" },
  love: { modifiers: ["cmd"], key: "l" },
  ban: { modifiers: ["cmd"], key: "backspace" },
  fwd: { modifiers: ["cmd", "shift"], key: "arrowRight" },
  back: { modifiers: ["cmd", "shift"], key: "arrowLeft" },
  youtube: { modifiers: ["cmd"], key: "o" },
  copy: { modifiers: ["cmd", "shift"], key: "c" },
  detail: { modifiers: ["cmd"], key: "y" },
  refresh: { modifiers: ["cmd"], key: "r" },
  top: { modifiers: ["cmd", "shift"], key: "arrowUp" },
  remove: { modifiers: ["ctrl"], key: "x" },
  playNow: { modifiers: ["cmd"], key: "return" },
  pasteNext: { modifiers: ["cmd", "shift"], key: "v" },
  steer: { modifiers: ["cmd", "shift"], key: "s" },
  refill: { modifiers: ["cmd", "shift"], key: "r" },
  config: { modifiers: ["cmd", "shift"], key: "," },
  log: { modifiers: ["cmd", "shift"], key: "l" },
} satisfies Record<string, Keyboard.Shortcut>;

async function confirmBan(t: Track): Promise<boolean> {
  return confirmAlert({
    title: "Not for Me?",
    message: `“${titleOf(t)}” will never play again and won't steer recommendations.`,
    icon: { source: Icon.XMarkCircle, tintColor: EMBER },
    primaryAction: { title: "Never Again", style: Alert.ActionStyle.Destructive },
  });
}

/** Position that keeps ticking between polls while playing. */
function useLivePosition(status?: Status): number | undefined {
  const fetchedAt = useRef(Date.now());
  const seen = useRef(status);
  if (seen.current !== status) {
    // reset during render, so fresh data never gets a stale offset added
    seen.current = status;
    fetchedAt.current = Date.now();
  }
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!status?.playing) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [status?.playing]);
  const cur = status?.current;
  if (!cur) return undefined;
  const extra = status.playing ? (Date.now() - fetchedAt.current) / 1000 : 0;
  return Math.min(cur.position_s + extra, cur.duration_s ?? Infinity);
}

export default function Command() {
  // On by default (big artwork and the full title); ⌘Y toggles and the choice is remembered.
  const [showDetail, setShowDetail] = useCachedState("showDetail", true);
  const [selected, setSelected] = useState<string | undefined>();

  // Polled: no failure toast every 5 s; the error states below explain it instead.
  const status = useCachedPromise(() => sr("status"), [], { keepPreviousData: true, onError: () => undefined });
  const queue = useCachedPromise(() => sr("queue", [QUEUE_LIMIT]), [], { keepPreviousData: true });
  const history = useCachedPromise(() => sr("history", [HISTORY_LIMIT]), [], { keepPreviousData: true });

  // Poll status only (every CLI call lands in the app log); never overlap polls.
  const statusLoading = useRef(false);
  statusLoading.current = status.isLoading;
  useEffect(() => {
    const t = setInterval(() => {
      if (!statusLoading.current) status.revalidate();
    }, POLL_MS);
    return () => clearInterval(t);
  }, []);

  // Refetch the lists only when the station actually moved.
  const cur = status.data?.current;
  const stationKey = `${cur?.id ?? "-"}|${status.data?.queue_count ?? "-"}`;
  const lastKey = useRef(stationKey);
  useEffect(() => {
    if (lastKey.current === stationKey) return;
    lastKey.current = stationKey;
    queue.revalidate();
    history.revalidate();
  }, [stationKey]);

  const position = useLivePosition(status.data);
  const selectedVideo = selected?.split(":")[1];
  const isVideoId = !!selectedVideo && /^[A-Za-z0-9_-]{11}$/.test(selectedVideo);
  const why = useCachedPromise((id: string) => sr("why", [id]), [selectedVideo ?? ""], {
    execute: showDetail && isVideoId,
    keepPreviousData: false,
  });

  const refreshAll = () => {
    status.revalidate();
    queue.revalidate();
    history.revalidate();
  };

  const err = status.error;
  // Cached data would otherwise hide these, showing a stale set with a ticking clock.
  if (err && (!status.data || err instanceof CliMissingError || err instanceof NotRunningError)) {
    if (err instanceof CliMissingError) {
      return (
        <List>
          <List.EmptyView
            icon={{ source: Icon.Download, tintColor: EMBER }}
            title="setradio CLI not found"
            description={`Install SetRadio with Homebrew:\n${INSTALL_HINT}\n\nOr set the CLI path in the extension preferences.`}
            actions={
              <ActionPanel>
                <Action.CopyToClipboard title="Copy Install Command" content={INSTALL_HINT} />
                <Action.OpenInBrowser title="Open SetRadio on GitHub" url="https://github.com/pascalwhoop/setradio" />
              </ActionPanel>
            }
          />
        </List>
      );
    }
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.Livestream, tintColor: EMBER }}
          title={err instanceof NotRunningError ? "SetRadio isn't running" : "Can't reach SetRadio"}
          description={err instanceof NotRunningError ? "Start the menu-bar app, then refresh." : describeError(err)}
          actions={
            <ActionPanel>
              <Action
                title="Open SetRadio"
                icon={Icon.Play}
                onAction={async () => {
                  await openSetRadioApp();
                  setTimeout(refreshAll, 1500);
                }}
              />
              <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={shortcuts.refresh} onAction={refreshAll} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const s = status.data;
  const queued = queue.data ?? [];
  const played = (history.data ?? []).filter((h) => h.id !== cur?.id);
  const dataDir = s?.data_dir ?? join(homedir(), "Library/Application Support/SetRadio");

  const globalActions = (
    <>
      <ActionPanel.Section title="Station">
        <Action
          title="Play Copied Link Next"
          icon={Icon.Clipboard}
          shortcut={shortcuts.pasteNext}
          onAction={async () => {
            const r = await withToast(
              "Fetching the set…",
              async () => sr("next", [await copiedVideo()]),
              (r) => {
                return `Plays next: ${titleOf(r.set)}`;
              },
            );
            if (r) refreshAll();
          }}
        />
        <Action
          title="Steer from Copied Link"
          icon={Icon.Compass}
          shortcut={shortcuts.steer}
          onAction={async () => {
            const r = await withToast("Steering…", async () => sr("seed", [await copiedSteerLink()]), seedMessage);
            if (r) refreshAll();
          }}
        />
        <Action
          title="Refill Cache"
          icon={Icon.Download}
          shortcut={shortcuts.refill}
          onAction={() =>
            withToast(
              "Refilling cache…",
              () => sr("refill"),
              (r) => `${r.cached_hours} h cached`,
            )
          }
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title={showDetail ? "Hide Details" : "Show Details"}
          icon={Icon.Sidebar}
          shortcut={shortcuts.detail}
          onAction={() => setShowDetail((v) => !v)}
        />
        <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={shortcuts.refresh} onAction={refreshAll} />
        <Action.Push title="Show Log" icon={Icon.Terminal} shortcut={shortcuts.log} target={<LogView />} />
        <Action.Open
          title="Open Config"
          icon={Icon.Gear}
          shortcut={shortcuts.config}
          target={join(dataDir, "config.json")}
        />
      </ActionPanel.Section>
    </>
  );

  const linkActions = (t: Track) => (
    <ActionPanel.Section>
      <Action.OpenInBrowser title="Open on YouTube" url={watchUrl(t.id)} shortcut={shortcuts.youtube} />
      <Action.CopyToClipboard title="Copy Link" content={watchUrl(t.id)} shortcut={shortcuts.copy} />
    </ActionPanel.Section>
  );

  const loveAction = (t: Track, isCurrent: boolean) => (
    <Action
      title="Love"
      icon={{ source: Icon.Heart, tintColor: EMBER }}
      shortcut={shortcuts.love}
      onAction={async () => {
        if (isCurrent) {
          await status.mutate(
            withToast(
              "Loving…",
              () => sr("love", [t.id]),
              (r) => `♥ Loved ${titleOf(r.loved)}`,
            ),
            {
              optimisticUpdate: (d) => (d?.current ? { ...d, current: { ...d.current, loved: true } } : d),
            },
          );
        } else {
          await withToast(
            "Loving…",
            () => sr("love", [t.id]),
            (r) => `♥ Loved ${titleOf(r.loved)}`,
          );
        }
        refreshAll();
      }}
    />
  );

  const banAction = (t: Track) => (
    <Action
      title="Not for Me"
      icon={{ source: Icon.XMarkCircle, tintColor: EMBER }}
      style={Action.Style.Destructive}
      shortcut={shortcuts.ban}
      onAction={async () => {
        if (!(await confirmBan(t))) return;
        await withToast(
          "Banning…",
          () => sr("ban", [t.id]),
          (r) => `🚫 Never again: ${titleOf(r.banned)}`,
        );
        refreshAll();
      }}
    />
  );

  const nowActions = (c: CurrentTrack) => (
    <ActionPanel>
      <ActionPanel.Section title={titleOf(c)}>
        <Action
          title={s?.playing ? "Pause" : "Play"}
          icon={s?.playing ? Icon.Pause : Icon.Play}
          onAction={() =>
            safe(
              status.mutate(sr("toggle"), {
                optimisticUpdate: (d) => (d ? { ...d, playing: !d.playing } : d),
              }),
            )
          }
        />
        <Action
          title="Skip"
          icon={Icon.Forward}
          shortcut={shortcuts.skip}
          onAction={async () => {
            const r = await withToast(
              "Skipping…",
              () => sr("skip"),
              (st) => (st.current ? `⏭ ${titleOf(st.current)}` : "⏭ Skipped"),
            );
            if (r) refreshAll();
          }}
        />
        {loveAction(c, true)}
        {banAction(c)}
        <Action
          title="Jump Forward 5 Minutes"
          icon={Icon.ArrowClockwise}
          shortcut={shortcuts.fwd}
          onAction={() => safe(status.mutate(sr("jump", [300])))}
        />
        <Action
          title="Jump Back 5 Minutes"
          icon={Icon.ArrowCounterClockwise}
          shortcut={shortcuts.back}
          onAction={() => safe(status.mutate(sr("jump", [-300])))}
        />
      </ActionPanel.Section>
      {linkActions(c)}
      {globalActions}
    </ActionPanel>
  );

  const queueActions = (q: QueueItem) => (
    <ActionPanel>
      <ActionPanel.Section title={titleOf(q)}>
        <Action
          title="Play Now"
          icon={Icon.Play}
          onAction={async () => {
            // move + skip instead of `playnow`, which would also make the set a loved seed
            const r = await withToast(
              "Switching…",
              async () => {
                if (q.index > 0) await sr("move", [q.id, 0]);
                return sr("skip");
              },
              (st) => `▶ Playing: ${titleOf(st.current ?? q)}`,
            );
            if (r) refreshAll();
          }}
        />
        {q.index > 0 && (
          <Action
            title="Move to Top"
            icon={Icon.ArrowUp}
            shortcut={shortcuts.top}
            onAction={async () => {
              await safe(
                queue.mutate(sr("move", [q.id, 0]), {
                  optimisticUpdate: (d) =>
                    d && [{ ...q, index: 0 }, ...d.filter((x) => x.id !== q.id)].map((x, i) => ({ ...x, index: i })),
                }),
              );
            }}
          />
        )}
        <Action
          title="Remove from Queue"
          icon={Icon.Trash}
          shortcut={shortcuts.remove}
          onAction={async () => {
            await queue.mutate(
              withToast(
                "Removing…",
                () => sr("remove", [q.id]),
                () => `Removed ${titleOf(q)}`,
              ),
              { optimisticUpdate: (d) => d?.filter((x) => x.id !== q.id) },
            );
            status.revalidate();
          }}
        />
        {loveAction(q, false)}
        {banAction(q)}
      </ActionPanel.Section>
      {linkActions(q)}
      {globalActions}
    </ActionPanel>
  );

  const historyActions = (h: HistoryItem) => (
    <ActionPanel>
      <ActionPanel.Section title={titleOf(h)}>
        <Action
          title="Play Next"
          icon={Icon.Plus}
          onAction={async () => {
            const r = await withToast(
              "Fetching the set…",
              () => sr("next", [h.id]),
              (r) => `Plays next: ${titleOf(r.set)}`,
            );
            if (r) refreshAll();
          }}
        />
        <Action
          title="Play Now"
          icon={Icon.Play}
          shortcut={shortcuts.playNow}
          onAction={async () => {
            const r = await withToast(
              "Fetching the set…",
              () => sr("playnow", [h.id]),
              (r) => `▶ Playing: ${titleOf(r.set)}`,
            );
            if (r) refreshAll();
          }}
        />
        {!h.loved && loveAction(h, false)}
      </ActionPanel.Section>
      {linkActions(h)}
      {globalActions}
    </ActionPanel>
  );

  const detail = (t: Track, extra?: { position?: number; playing?: boolean; loved?: boolean }) => {
    const w = why.data?.id === t.id ? why.data : undefined;
    const md = `![](${bigThumbnail(t.id)})\n\n## ${titleOf(t)}`;
    return (
      <List.Item.Detail
        isLoading={why.isLoading && !w}
        markdown={md}
        metadata={
          <List.Item.Detail.Metadata>
            {t.channel && <List.Item.Detail.Metadata.Label title="Channel" text={t.channel} icon={Icon.Person} />}
            <List.Item.Detail.Metadata.Label
              title={extra?.position !== undefined ? "Position" : "Duration"}
              text={
                extra?.position !== undefined
                  ? `${formatDuration(extra.position)} / ${formatDuration(t.duration_s)}`
                  : formatDuration(t.duration_s)
              }
              icon={Icon.Clock}
            />
            {extra?.loved && (
              <List.Item.Detail.Metadata.Label title="Loved" icon={{ source: Icon.Heart, tintColor: EMBER }} />
            )}
            {w && (
              <>
                <List.Item.Detail.Metadata.Separator />
                <List.Item.Detail.Metadata.TagList title="Quality">
                  <List.Item.Detail.Metadata.TagList.Item
                    text={`q${w.quality >= 0 ? "+" : ""}${w.quality}`}
                    color={w.quality >= w.min_quality ? EMBER : Color.SecondaryText}
                  />
                  <List.Item.Detail.Metadata.TagList.Item text={`min ${w.min_quality}`} color={Color.SecondaryText} />
                </List.Item.Detail.Metadata.TagList>
                {w.rules.map((r, i) => (
                  <List.Item.Detail.Metadata.Label key={i} title={i === 0 ? "Why" : ""} text={r} />
                ))}
                <List.Item.Detail.Metadata.Label title="Verdict" text={w.verdict} />
              </>
            )}
            {why.error && !w && <List.Item.Detail.Metadata.Label title="Why" text={describeError(why.error)} />}
            <List.Item.Detail.Metadata.Separator />
            <List.Item.Detail.Metadata.Link title="YouTube" text={t.id} target={watchUrl(t.id)} />
          </List.Item.Detail.Metadata>
        }
      />
    );
  };

  const stateTag = (st: Status): List.Item.Accessory =>
    st.waiting_for_download
      ? { tag: { value: "Buffering", color: Color.Orange }, icon: Icon.Download }
      : st.playing
        ? { tag: { value: "Playing", color: EMBER }, icon: { source: Icon.SpeakerOn, tintColor: EMBER } }
        : { tag: { value: "Paused", color: Color.SecondaryText }, icon: Icon.Pause };

  const nowSubtitle = s
    ? [`${s.cached_hours} h cached`, s.activity !== "Idle" ? s.activity : undefined].filter(Boolean).join(" · ")
    : undefined;

  return (
    <List
      isLoading={!status.data || queue.isLoading || history.isLoading}
      isShowingDetail={showDetail}
      searchBarPlaceholder="Filter sets…"
      onSelectionChange={(id) => setSelected(id ?? undefined)}
    >
      <List.Section title="Now Playing" subtitle={nowSubtitle}>
        {s && cur ? (
          <List.Item
            id={itemId("now", cur.id)}
            icon={thumb(cur.id)}
            title={titleOf(cur)}
            subtitle={showDetail ? undefined : cur.channel}
            keywords={cur.channel ? [cur.channel] : undefined}
            accessories={
              showDetail
                ? [stateTag(s)]
                : [
                    ...(cur.loved ? [{ icon: { source: Icon.Heart, tintColor: EMBER }, tooltip: "Loved" }] : []),
                    { text: `${formatDuration(position)} / ${formatDuration(cur.duration_s)}` },
                    stateTag(s),
                  ]
            }
            detail={detail(cur, { position, playing: s.playing, loved: cur.loved })}
            actions={nowActions(cur)}
          />
        ) : (
          s && (
            <List.Item
              id="now:none"
              icon={{ source: Icon.Music, tintColor: EMBER }}
              title={s.waiting_for_download ? "Downloading the first set…" : "Nothing playing"}
              subtitle={`${s.queue_count} sets queued`}
              actions={
                <ActionPanel>
                  <Action title="Play" icon={Icon.Play} onAction={() => safe(status.mutate(sr("play")))} />
                  {globalActions}
                </ActionPanel>
              }
            />
          )
        )}
      </List.Section>
      <List.Section title="Up Next" subtitle={s ? `${s.queue_count} sets` : undefined}>
        {queued.map((q) => (
          <List.Item
            key={itemId("queue", q.id)}
            id={itemId("queue", q.id)}
            icon={thumb(q.id)}
            title={titleOf(q)}
            subtitle={showDetail ? undefined : q.channel}
            keywords={q.channel ? [q.channel] : undefined}
            accessories={showDetail ? undefined : [{ text: formatDuration(q.duration_s), icon: Icon.Clock }]}
            detail={detail(q)}
            actions={queueActions(q)}
          />
        ))}
      </List.Section>
      <List.Section title="Recently Played">
        {played.map((h) => (
          <List.Item
            key={itemId("history", h.id)}
            id={itemId("history", h.id)}
            icon={thumb(h.id)}
            title={titleOf(h)}
            subtitle={showDetail ? undefined : h.channel}
            keywords={h.channel ? [h.channel] : undefined}
            accessories={
              showDetail
                ? undefined
                : [
                    ...(h.loved ? [{ icon: { source: Icon.Heart, tintColor: EMBER }, tooltip: "Loved" }] : []),
                    ...(h.finished ? [{ icon: Icon.CheckCircle, tooltip: "Finished" }] : []),
                    { text: formatDuration(h.duration_s), icon: Icon.Clock },
                  ]
            }
            detail={detail(h, { loved: h.loved })}
            actions={historyActions(h)}
          />
        ))}
      </List.Section>
    </List>
  );
}

function LogView() {
  const { data, isLoading, revalidate } = usePromise(() => sr("log", [200]));
  const lines = (data ?? []).slice().reverse().join("\n");
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="SetRadio Log"
      markdown={`\`\`\`\n${lines || "(empty)"}\n\`\`\``}
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} shortcut={shortcuts.refresh} onAction={revalidate} />
          <Action.CopyToClipboard title="Copy Log" content={(data ?? []).join("\n")} />
        </ActionPanel>
      }
    />
  );
}
