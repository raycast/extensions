import { useEffect, useState } from "react";
import fs from "node:fs";
import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Image,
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
import { openCommand } from "../lib/command-actions.js";
import { Follow, changeMode, followStatus, nextCheckText, remaining, retryFailed } from "../lib/follow.js";
import { checkSoon, followsDir, stopFollowing } from "../lib/follow-run.js";
import { lastBackgroundRun, readFollow, readFollows, updateFollow } from "../lib/follow-store.js";
import { errorText, plural } from "../lib/format.js";
import { settleOnStart } from "../lib/jobs/env.js";
import { FollowForm } from "./follow-form.js";

const LOOK_MS = 2_000;
/** Raycast runs the check every five minutes: after this long without one, it doesn't run it at all. */
const NO_BACKGROUND_MS = 30 * 60_000;

/** The followed channels as they are on disk, looked at every two seconds while the view is open. */
function useFollows(): { follows?: Follow[]; background: boolean; reload: () => void } {
  const [state, setState] = useState<{ key: string; follows: Follow[]; background: boolean }>();
  const reload = () => {
    const root = followsDir();
    // What is known of a big channel is thousands of ids nobody looks at here.
    const follows = readFollows(root).map((f) => ({ ...f, seen: [], wanted: undefined }));
    const ran = lastBackgroundRun(root);
    const background = ran !== undefined && Date.now() - ran < NO_BACKGROUND_MS;
    const key = JSON.stringify([follows, background]);
    setState((old) => (old?.key === key ? old : { key, follows, background }));
  };
  useEffect(() => {
    void settleOnStart();
    reload();
    const timer = setInterval(reload, LOOK_MS);
    return () => clearInterval(timer);
  }, []);
  return { follows: state?.follows, background: state?.background ?? true, reload };
}

function iconOf(follow: Follow): Image.ImageLike {
  if (follow.paused) return { source: Icon.Pause, tintColor: Color.SecondaryText };
  if (follow.lastError) return { source: Icon.ExclamationMark, tintColor: Color.Orange };
  if (follow.listing || remaining(follow) > 0) return { source: Icon.Download, tintColor: Color.Blue };
  return { source: follow.finishedAt ? Icon.CheckCircle : Icon.Bell, tintColor: Color.Green };
}

const time = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

const MODE_TEXT = { new: "What's new", all: "Everything, then what's new", once: "Everything, once" };
const MEDIA_TEXT = { prefs: "As set in preferences", video: "Video", audio: "Audio" };

function FollowDetail({ follow }: { follow: Follow }) {
  const { Label, Link, Separator } = List.Item.Detail.Metadata;
  const next = nextCheckText(follow, Date.now());
  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <Label title="Status" text={followStatus(follow)} />
          {follow.lastError && <Label title="Last Error" text={follow.lastError.message} />}
          <Label title="Saved" text={plural(follow.saved, "file")} />
          {follow.skipped > 0 && <Label title="Not Saved" text={plural(follow.skipped, "item")} />}
          <Separator />
          <Label title="Downloads" text={MODE_TEXT[follow.mode]} />
          <Label title="Save As" text={MEDIA_TEXT[follow.media]} />
          <Label title="Folder" text={follow.folder} />
          <Link title="Channel" text={follow.url.replace(/^https?:\/\/(www\.)?/, "")} target={follow.url} />
          {follow.checkedAt && <Label title="Last Look" text={time(follow.checkedAt)} />}
          {next && <Label title="Next Look" text={next} />}
          {follow.recent.length > 0 && <Separator />}
          {follow.recent.slice(0, 8).map((r, i) => (
            <Label key={`${r.at}-${i}`} title={i === 0 ? "Latest" : ""} text={r.title} icon={Icon.Check} />
          ))}
          {follow.failed.length > 0 && <Separator />}
          {follow.failed.slice(0, 8).map((f, i) => (
            <Label
              key={f.item.id}
              title={i === 0 ? "Couldn't Be Saved" : ""}
              text={`${f.item.title}: ${f.message}`}
              icon={Icon.XMarkCircle}
            />
          ))}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** Look at one channel now, and say what came of it. */
async function checkNow(follow: Follow) {
  const root = followsDir();
  const from = Date.now();
  const toast = await showToast({ style: Toast.Style.Animated, title: `Checking ${follow.title}` });
  try {
    await updateFollow(root, follow.id, (f) => void (f.nextCheckAt = 0));
    await checkSoon();
    for (;;) {
      const now = readFollow(root, follow.id);
      if (!now) return void toast.hide();
      if ((now.checkedAt ?? 0) >= from) {
        const found = remaining(now) - remaining(follow);
        toast.style = Toast.Style.Success;
        toast.title = found > 0 ? `${found} New` : "Nothing New";
        toast.message = follow.title;
        return;
      }
      if (now.lastError && now.lastError.at >= from) throw new Error(now.lastError.message);
      if (Date.now() - from > 120_000) {
        toast.style = Toast.Style.Success;
        toast.title = "Still Checking";
        toast.message = "It goes on in the background.";
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't Check ${follow.title}`;
    toast.message = errorText(error);
  }
}

const NEW_SHORTCUT = Keyboard.Shortcut.Common.New;

export function FollowedChannels({ initialUrl, whole }: { initialUrl?: string; whole?: boolean }) {
  const [adding, setAdding] = useState(initialUrl);
  const { follows, background, reload } = useFollows();
  const { pop } = useNavigation();
  const root = followsDir();

  if (adding !== undefined) {
    return (
      <FollowForm
        root
        link={adding}
        whole={whole}
        onSaved={() => {
          setAdding(undefined);
          reload();
        }}
      />
    );
  }

  const back = () => {
    pop();
    reload();
  };
  const add = (
    <Action.Push
      icon={Icon.Plus}
      title="Follow New Channel"
      shortcut={NEW_SHORTCUT}
      target={<FollowForm onSaved={back} />}
      onPop={reload}
    />
  );
  const change = async (follow: Follow, work: (f: Follow) => void) => {
    await updateFollow(root, follow.id, work);
    reload();
    void checkSoon();
  };

  async function stop(follow: Follow) {
    const waiting = remaining(follow);
    const sure = await confirmAlert({
      title: `Stop Following ${follow.title}?`,
      message: `What was downloaded stays.${waiting > 0 ? ` ${plural(waiting, "item")} not downloaded yet ${waiting === 1 ? "is" : "are"} dropped, but one that runs now is finished.` : ""}`,
      icon: Icon.BellDisabled,
      primaryAction: { title: "Stop Following", style: Alert.ActionStyle.Destructive },
    });
    if (!sure) return;
    await stopFollowing(follow);
    reload();
  }

  return (
    <List isLoading={!follows} isShowingDetail={!!follows?.length} searchBarPlaceholder="Search followed channels">
      <List.EmptyView
        icon={Icon.Bell}
        title="No Followed Channels"
        description="Follow a channel, playlist or podcast to have everything new downloaded by itself, or download a whole channel."
        actions={<ActionPanel>{add}</ActionPanel>}
      />
      {!background && !!follows?.length && (
        <List.Section title="Not Checked by Itself">
          <List.Item
            icon={{ source: Icon.Warning, tintColor: Color.Orange }}
            title="Turn on Background Checks"
            detail={
              <List.Item.Detail markdown="Raycast hasn't checked your channels in the background for a while, or never has. It starts to once you run **Check Followed Channels** yourself; press Enter to do that now. If it's turned off in Raycast's settings, turn on Background Refresh for that command there." />
            }
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.Power}
                  title="Turn on Background Checks"
                  onAction={() =>
                    launchCommand({ name: "check-follows", type: LaunchType.UserInitiated }).catch((error) =>
                      showToast({
                        style: Toast.Style.Failure,
                        title: "Couldn't Run the Check",
                        message: errorText(error),
                      }),
                    )
                  }
                />
                {add}
              </ActionPanel>
            }
          />
        </List.Section>
      )}
      <List.Section title="Channels">
        {follows?.map((follow) => (
          <List.Item
            key={follow.id}
            id={follow.id}
            icon={iconOf(follow)}
            title={follow.title}
            keywords={[follow.site, follow.url]}
            accessories={[{ text: followStatus(follow) }]}
            detail={<FollowDetail follow={follow} />}
            actions={
              <ActionPanel title={follow.title}>
                {fs.existsSync(follow.folder) && (
                  <Action icon={Icon.Folder} title="Open Folder" onAction={() => open(follow.folder)} />
                )}
                {follow.mode !== "once" && !follow.paused && (
                  <Action
                    icon={Icon.ArrowClockwise}
                    title="Check Now"
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => checkNow(follow).finally(reload)}
                  />
                )}
                {follow.queued.length > 0 && (
                  <Action icon={Icon.Download} title="Show Downloads" onAction={() => openCommand("history")} />
                )}
                <Action.OpenInBrowser title="Open Channel" url={follow.url} shortcut={Keyboard.Shortcut.Common.Open} />
                <ActionPanel.Section>
                  {follow.failed.length + follow.retry.length > 0 && (
                    <Action
                      icon={Icon.RotateClockwise}
                      title="Try Failed Ones Again"
                      onAction={() => change(follow, retryFailed)}
                    />
                  )}
                  {follow.mode === "new" && (
                    <Action
                      icon={Icon.Tray}
                      title="Download Everything Older Too"
                      onAction={() => change(follow, (f) => changeMode(f, "all"))}
                    />
                  )}
                  {follow.finishedAt !== undefined && (
                    <Action
                      icon={Icon.Bell}
                      title="Follow for New Ones"
                      onAction={() => change(follow, (f) => changeMode(f, "all"))}
                    />
                  )}
                  {!follow.finishedAt && (
                    <Action
                      icon={follow.paused ? Icon.Play : Icon.Pause}
                      title={follow.paused ? "Resume" : "Pause"}
                      onAction={() =>
                        change(follow, (f) => {
                          if (follow.paused) delete f.paused;
                          else f.paused = true;
                        })
                      }
                    />
                  )}
                  <Action.Push
                    icon={Icon.Pencil}
                    title="Edit…"
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<FollowForm follow={follow} onSaved={back} />}
                  />
                  <Action
                    icon={Icon.BellDisabled}
                    title="Stop Following"
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={() => stop(follow)}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>{add}</ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
