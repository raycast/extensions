// The memes for one picture: each round of /analyze + /render is a section (newest first). Enter copies a meme,
// ⌘↵ pastes it into the app you were in. Typing in the search bar is a nudge for the next round ("meaner").

import {
  Action,
  ActionPanel,
  Clipboard,
  Grid,
  Icon,
  Keyboard,
  Toast,
  launchCommand,
  LaunchType,
  open,
  openExtensionPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { copyFile } from "node:fs/promises";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useRef, useState } from "react";
import { LicenseError, PaywallError, makeMemes, type AnalyzeOptions } from "./api";
import { upgradeUrl } from "./license";
import { LicenseForm } from "./set-license-key";
import { dir, prune, toAnalyzeJpeg } from "./image";
import { readChatText } from "./chat-text";

/** Opens Set License Key; launchCommand throws if that command is disabled, so say so instead. */
async function openLicense() {
  try {
    await launchCommand({ name: "set-license-key", type: LaunchType.UserInitiated });
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't open Set License Key" });
  }
}

type Meme = { id: string; templateId: string; name: string; captions: string; path: string };
type Round = { title: string; memes: Meme[] };

export function MemeGrid({ picture, emptyHint }: { picture: () => Promise<string | null>; emptyHint: string }) {
  const image = useRef<string | null>(null);
  const picturePath = useRef<string | null>(null);
  const chatText = useRef<string | undefined>(undefined);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [nudge, setNudge] = useState("");
  /** Set once the free batches are used up (or the subscription ended): the grid offers the upgrade. */
  const [paywall, setPaywall] = useState<{ message: string; url: string } | null>(null);
  const lastRound = useRef<{ title: string; opts: AnalyzeOptions }>({ title: "Memes", opts: {} });

  const seen = () => rounds.flatMap((r) => r.memes);

  async function makeRound(title: string, opts: AnalyzeOptions = {}) {
    if (!image.current) return;
    lastRound.current = { title, opts };
    setLoading(true);
    const toast = await showToast({ style: Toast.Style.Animated, title: "Writing captions…" });
    try {
      // Read once per picture (a failed read is tried again next round).
      if (chatText.current === undefined && picturePath.current)
        chatText.current = await readChatText(picturePath.current);
      const batch = await makeMemes(image.current, { ...opts, chatText: chatText.current });
      const drawn = batch.memes;
      if (!drawn.length) throw new Error("No memes came back. Try another picture.");
      const out = dir("memes");
      const stamp = Date.now();
      const memes = drawn.map((m, i) => {
        const path = join(out, `${stamp}-${i}-${m.templateId.replace(/[^\w-]/g, "_")}.jpg`);
        writeFileSync(path, m.jpeg);
        return { id: `${stamp}-${i}`, templateId: m.templateId, name: m.name, captions: m.captions, path };
      });
      prune(out, 96);
      // Pruning may have deleted an old round's files: drop those rounds rather than show memes that can't be copied.
      setRounds((r) => [{ title, memes }, ...r].filter((round) => round.memes.every((m) => existsSync(m.path))));
      setProblem(null);
      setPaywall(null);
      if (batch.freeLeft !== null) {
        toast.style = Toast.Style.Success;
        toast.title =
          batch.freeLeft === 0
            ? "That was your last free batch"
            : `${batch.freeLeft} free batch${batch.freeLeft === 1 ? "" : "es"} left`;
        toast.primaryAction = { title: "Get Unlimited", onAction: () => open(upgradeUrl()) };
      } else {
        await toast.hide();
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      toast.style = Toast.Style.Failure;
      if (e instanceof PaywallError) {
        setPaywall({ message, url: e.upgradeUrl });
        toast.title = "Out of free memes";
        toast.message = message;
        toast.primaryAction = { title: "Get Unlimited", onAction: () => open(e.upgradeUrl) };
        return;
      }
      toast.title = e instanceof LicenseError ? "License key not accepted" : "Couldn't make memes";
      toast.message = message;
      toast.primaryAction =
        e instanceof LicenseError
          ? { title: "Set License Key", onAction: openLicense }
          : { title: "Retry", onAction: () => makeRound(title, opts) };
      if (!rounds.length) setProblem(message);
    } finally {
      setLoading(false);
    }
  }

  // Get the picture and shrink it, then make the first round. A failure shows in the grid with a Retry action.
  const prepared = usePromise(
    async () => {
      const path = await picture();
      if (!path) throw new Error(emptyHint);
      picturePath.current = path;
      chatText.current = undefined;
      image.current = await toAnalyzeJpeg(path);
      return path;
    },
    [],
    {
      onData: () => makeRound("Memes"),
      onError: () => setLoading(false),
    },
  );

  const more = () =>
    makeRound(`More (${rounds.length + 1})`, {
      exclude: seen().map((m) => m.templateId),
      direction: nudge || undefined,
    });
  const rewrite = () =>
    makeRound(`“${nudge.trim()}”`, {
      direction: nudge,
      avoidCaptions: seen().map((m) => m.captions),
    });

  const retry = () => makeRound(lastRound.current.title, lastRound.current.opts);
  /** Retry whatever failed: getting the picture, or the last round. */
  const retryAll = () => {
    setProblem(null);
    if (image.current) return retry();
    setLoading(true);
    prepared.revalidate();
  };
  const problemText = prepared.isLoading ? null : (prepared.error?.message ?? problem);
  const upgradeActions = (
    <>
      <Action.OpenInBrowser title="Get Unlimited ($9.99/Month)" icon={Icon.Star} url={paywall?.url ?? upgradeUrl()} />
      <Action.Push title="Enter License Key" icon={Icon.Key} target={<LicenseForm onDone={retry} />} />
    </>
  );

  const roundActions = (
    <>
      {nudge.trim() ? (
        <Action
          title={`Rewrite: ${nudge.trim()}`}
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={rewrite}
        />
      ) : null}
      <Action title="More Memes" icon={Icon.Plus} shortcut={{ modifiers: ["cmd"], key: "m" }} onAction={more} />
    </>
  );

  return (
    <Grid
      columns={3}
      fit={Grid.Fit.Contain}
      aspectRatio="1"
      isLoading={loading}
      filtering={false}
      searchText={nudge}
      onSearchTextChange={setNudge}
      searchBarPlaceholder="Nudge the jokes (e.g. meaner, about Dan being late), then ⌘R"
    >
      {rounds.length === 0 && paywall ? (
        <Grid.EmptyView
          icon={Icon.Star}
          title={paywall.message}
          description="Clapback for Raycast is $9.99/month for unlimited memes on up to 3 Macs. Already paid? Enter your license key."
          actions={<ActionPanel>{upgradeActions}</ActionPanel>}
        />
      ) : rounds.length === 0 ? (
        <Grid.EmptyView
          icon={problemText ? Icon.Warning : Icon.Image}
          title={problemText ?? "Reading your picture…"}
          description={problemText ? undefined : "Picking templates and writing captions takes a few seconds."}
          actions={
            problemText ? (
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={retryAll} />
                <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              </ActionPanel>
            ) : undefined
          }
        />
      ) : (
        rounds.map((round, ri) => (
          <Grid.Section key={round.memes[0]?.id ?? ri} title={round.title}>
            {round.memes.map((m) => (
              <Grid.Item
                key={m.id}
                content={{ source: m.path }}
                title={m.captions || m.name}
                subtitle={m.name}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      <Action
                        title="Copy Meme"
                        icon={Icon.Clipboard}
                        onAction={async () => {
                          await Clipboard.copy({ file: m.path });
                          await showHUD("Meme copied");
                        }}
                      />
                      <Action.Paste title="Paste Meme" content={{ file: m.path }} />
                    </ActionPanel.Section>
                    <ActionPanel.Section>{paywall ? upgradeActions : roundActions}</ActionPanel.Section>
                    <ActionPanel.Section>
                      <Action
                        title="Save to Downloads"
                        icon={Icon.Download}
                        shortcut={Keyboard.Shortcut.Common.Save}
                        onAction={async () => {
                          const to = join(homedir(), "Downloads", `clapback-${m.templateId}-${Date.now()}.jpg`);
                          await copyFile(m.path, to);
                          await showToast({ style: Toast.Style.Success, title: "Saved to Downloads" });
                        }}
                      />
                      <Action.Open title="Open in Preview" target={m.path} application="Preview" />
                      <Action.ShowInFinder path={m.path} />
                      <Action.CopyToClipboard
                        title="Copy Captions"
                        content={m.captions}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            ))}
          </Grid.Section>
        ))
      )}
    </Grid>
  );
}
