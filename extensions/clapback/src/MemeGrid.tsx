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
  showHUD,
  showToast,
} from "@raycast/api";
import { copyFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { LicenseError, PaywallError, makeMemes, type AnalyzeOptions } from "./api";
import { upgradeUrl } from "./license";
import { LicenseForm } from "./set-license-key";
import { dir, prune, toAnalyzeJpeg } from "./image";
import { readChatText } from "./chat-text";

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
      setRounds((r) => [{ title, memes }, ...r]);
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
      if (e instanceof LicenseError)
        toast.primaryAction = {
          title: "Set License Key",
          onAction: () => launchCommand({ name: "set-license-key", type: LaunchType.UserInitiated }),
        };
      if (!rounds.length) setProblem(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const path = await picture();
        if (!path) {
          setProblem(emptyHint);
          setLoading(false);
          return;
        }
        picturePath.current = path;
        image.current = await toAnalyzeJpeg(path);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : String(e));
        setLoading(false);
        return;
      }
      await makeRound("Memes");
    })();
  }, []);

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
          icon={problem ? Icon.Warning : Icon.Image}
          title={problem ?? "Reading your picture…"}
          description={problem ? undefined : "Picking templates and writing captions takes a few seconds."}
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
