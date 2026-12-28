import { useEffect, useState } from "react";
import { Action, ActionPanel, Clipboard, Form, Icon, Toast, openExtensionPreferences, showToast } from "@raycast/api";
import {
  CHANNEL_TABS,
  ChannelTab,
  Follow,
  FollowMode,
  changeMode,
  changeSources,
  followFolder,
  followLink,
  looksFollowable,
  sameFollow,
  sourcesOf,
} from "../lib/follow.js";
import { checkSoon, fetchListing, followsDir, newFollow, openFollowLink } from "../lib/follow-run.js";
import { createFollow, readFollows, updateFollow } from "../lib/follow-store.js";
import { errorText } from "../lib/format.js";
import type { MediaChoice } from "../lib/jobs/batch-jobs.js";
import { hostOf } from "../lib/kinds.js";
import { limitsEnabled } from "../lib/limits.js";
import { isYouTubeChannelUrl } from "../lib/rate-limit.js";
import { downloadPath } from "../utils.js";

const MINUTE = 60_000;
const INTERVALS: { title: string; value: number }[] = [
  { title: "Every 30 Minutes", value: 30 * MINUTE },
  { title: "Every Hour", value: 60 * MINUTE },
  { title: "Every 3 Hours", value: 180 * MINUTE },
  { title: "Every 12 Hours", value: 720 * MINUTE },
  { title: "Once a Day", value: 1440 * MINUTE },
];

const MODES: { title: string; value: FollowMode }[] = [
  { title: "Only What's New from Now On", value: "new" },
  { title: "Everything There Is, Then What's New", value: "all" },
  { title: "Everything There Is, Once", value: "once" },
];

const TAB_TITLE: Record<ChannelTab, string> = { videos: "Videos", shorts: "Shorts", streams: "Past Live Streams" };

/** The tabs of its channel a follow reads; none when it is no YouTube channel. */
function tabsOf(follow: Follow): ChannelTab[] {
  return CHANNEL_TABS.filter((tab) => follow.sources.some((source) => source.endsWith(`/${tab}`)));
}

/** A channel without Shorts, say: yt-dlp's words for a tab that isn't there. */
const NO_TAB_RE = /does not have an? [\w ]+ tab/i;

/** The lists of `sources` that exist, and the name the site gives them. */
async function readSources(sources: string[]): Promise<{ sources: string[]; title?: string }> {
  const found: string[] = [];
  let title: string | undefined;
  let missing: unknown;
  for (const source of sources) {
    try {
      const listing = await fetchListing(source, { from: 1, to: 5 });
      found.push(source);
      title ??= listing.title;
    } catch (error) {
      if (!NO_TAB_RE.test(errorText(error))) throw error;
      missing = error;
    }
  }
  if (found.length === 0) throw missing;
  return { sources: found, title };
}

/** Follow a new channel (`link`: filled in, `whole`: all of it is wanted), or change one that is followed (`follow`). */
export function FollowForm({
  link,
  whole,
  follow,
  root,
  onSaved,
}: {
  link?: string;
  whole?: boolean;
  follow?: Follow;
  /** The command opens with it: Raycast shows the command's own title there. */
  root?: boolean;
  onSaved: () => void;
}) {
  const [url, setUrl] = useState(link ?? "");
  const [urlError, setUrlError] = useState<string>();
  const [tabs, setTabs] = useState<string[]>(follow ? tabsOf(follow) : ["videos"]);
  const [mode, setMode] = useState<string>(follow?.mode ?? (whole ? "once" : "new"));
  const [media, setMedia] = useState<string>(follow?.media ?? "prefs");
  const [every, setEvery] = useState(String(follow?.everyMs ?? 60 * MINUTE));
  const [folder, setFolder] = useState<string[]>([follow?.folder ?? downloadPath]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (link || follow) return;
    Clipboard.readText().then(
      (text) => {
        const copied = text && followLink(text);
        if (copied && looksFollowable(copied)) setUrl((typed) => typed || copied);
      },
      () => undefined,
    );
  }, []);

  const target = followLink(follow?.url ?? url);
  const hasTabs = target !== undefined && isYouTubeChannelUrl(target);

  async function save() {
    if (busy) return;
    if (!target) {
      setUrlError("Paste a link to a channel, playlist or podcast");
      return;
    }
    if (hasTabs && tabs.length === 0) {
      await showToast({ style: Toast.Style.Failure, title: "Pick What to Follow", message: "Videos, Shorts or both." });
      return;
    }
    const root = followsDir();
    const chosen = { mode: mode as FollowMode, media: media as MediaChoice, everyMs: Number(every) };
    const wantedTabs = CHANNEL_TABS.filter((tab) => tabs.includes(tab));
    setBusy(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Reading the Channel" });
    try {
      if (follow) {
        // Only what is added needs a look at the site: the rest is known to be there.
        const wanted = hasTabs ? sourcesOf(target, wantedTabs) : follow.sources;
        const added = wanted.filter((source) => !follow.sources.includes(source));
        const found = added.length > 0 ? (await readSources(added)).sources : [];
        await updateFollow(root, follow.id, (f) => {
          changeSources(
            f,
            wanted.filter((source) => !added.includes(source) || found.includes(source)),
          );
          changeMode(f, chosen.mode);
          Object.assign(f, { media: chosen.media, everyMs: chosen.everyMs, folder: folder[0] ?? f.folder });
          f.nextCheckAt = Math.min(f.nextCheckAt, Date.now() + chosen.everyMs);
        });
        toast.title = "Saved";
      } else {
        const opened = await openFollowLink(target);
        const sources = sourcesOf(opened, wantedTabs);
        const known = readFollows(root).find((f) => sameFollow(f, sources));
        if (known) {
          toast.style = Toast.Style.Failure;
          toast.title = "Already Followed";
          toast.message = known.title;
          setBusy(false);
          return;
        }
        const read = await readSources(sources);
        const title = read.title ?? hostOf(opened);
        createFollow(
          root,
          newFollow({
            ...chosen,
            url: opened,
            title,
            sources: read.sources,
            folder: followFolder(folder[0] ?? downloadPath, title),
          }),
        );
        toast.title = chosen.mode === "once" ? `Downloading All of ${title}` : `Following ${title}`;
      }
      toast.style = Toast.Style.Success;
      void checkSoon();
      onSaved();
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't Read This Link";
      toast.message = errorText(error);
      toast.primaryAction = { title: "Copy Error", onAction: () => Clipboard.copy(errorText(error)) };
      toast.secondaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
      setBusy(false);
    }
  }

  return (
    <Form
      navigationTitle={root ? undefined : follow ? `Edit ${follow.title}` : "Follow Channel"}
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={follow ? Icon.Check : Icon.Plus}
            title={follow ? "Save Changes" : mode === "once" ? "Download the Whole Channel" : "Follow Channel"}
            onSubmit={save}
          />
        </ActionPanel>
      }
    >
      {follow ? (
        <Form.Description title="Channel" text={`${follow.title}\n${follow.url}`} />
      ) : (
        <Form.TextField
          id="followUrl"
          title="Link"
          autoFocus
          placeholder="https://www.youtube.com/@name"
          info="A YouTube channel or playlist, a TikTok or SoundCloud profile, a podcast (its RSS feed or its Apple Podcasts page), or a list on another site yt-dlp can read."
          value={url}
          error={urlError}
          onChange={(value) => {
            setUrl(value);
            setUrlError(undefined);
          }}
        />
      )}
      {hasTabs && (
        <Form.TagPicker id="followTabs" title="From the Channel" value={tabs} onChange={setTabs}>
          {CHANNEL_TABS.map((tab) => (
            <Form.TagPicker.Item key={tab} value={tab} title={TAB_TITLE[tab]} />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown id="followMode" title="Download" value={mode} onChange={setMode}>
        {MODES.map((m) => (
          <Form.Dropdown.Item key={m.value} value={m.value} title={m.title} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="followMedia"
        title="Save As"
        value={media}
        onChange={setMedia}
        info="Quality and format come from the extension's preferences."
      >
        <Form.Dropdown.Item value="prefs" title="As Set in Preferences" />
        <Form.Dropdown.Item value="video" title="Video" />
        <Form.Dropdown.Item value="audio" title="Audio" />
      </Form.Dropdown>
      {mode !== "once" && (
        <Form.Dropdown id="followEvery" title="Look for New" value={every} onChange={setEvery}>
          {INTERVALS.map((i) => (
            <Form.Dropdown.Item key={i.value} value={String(i.value)} title={i.title} />
          ))}
        </Form.Dropdown>
      )}
      <Form.FilePicker
        id="followFolder"
        title={follow ? "Folder" : "Save Inside"}
        info={follow ? undefined : "A folder named after the channel is made there."}
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
        value={folder}
        onChange={setFolder}
      />
      <Form.Description title="" text={howItGoes(mode as FollowMode, target)} />
    </Form>
  );
}

/** What happens once it is saved. */
function howItGoes(mode: FollowMode, target: string | undefined): string {
  const slow =
    target !== undefined && /(^|\.)youtube\.com$/.test(new URL(target).hostname) && limitsEnabled()
      ? " YouTube videos go one after another within the hourly limit set in the preferences, so a big channel takes days."
      : "";
  const lines = {
    new: "Nothing that is there already is downloaded. While Raycast runs, new videos are downloaded by themselves.",
    all: `The whole channel is downloaded, newest first, then every new video.${slow}`,
    once: `The whole channel is downloaded, newest first.${slow}`,
  };
  const goesOn = " It goes on by itself after a restart, and stops while less than 5 GB is free on the disk.";
  return mode === "new" ? lines.new : lines[mode] + goesOn;
}
