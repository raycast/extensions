import {
  Action,
  ActionPanel,
  Alert,
  Detail,
  Icon,
  confirmAlert,
  environment,
  open,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { InstallPageState, progressFigure } from "./install-mint";
import { openMint } from "./mint-cli";
import { UPDATE_WORDS, latestMintVersion, runUpdate } from "./update-mint";

const IMAGE = "![Mint sorts what fills your Mac into four groups](mint-map.jpg?raycast-width=600)";

/**
 * A Mint too old for these commands, or for one of them (`command`): one proposal, one yes, and Raycast does the
 * rest (Yukun, 2026-11-14: "你直接给着解决方案，用户 approve 就立马开始 fix 了"). The row names the version the
 * public feed has ready; ↵ Update Mint runs `runUpdate` (`update-mint.ts`) and hands back to the command (`onDone`,
 * its CLI check).
 */
export function UpdateMint({ command, onDone }: { command?: string; onDone: () => void }) {
  const latest = usePromise(latestMintVersion);
  const [progress, setProgress] = useState<InstallPageState["progress"]>();
  const [problem, setProblem] = useState<{ line: string; next?: "open-mint" | "open-dmg"; dmg?: string }>();

  // Set before the first await, so a second ↵ in the same moment starts nothing (review 12-03 C-F11); `busy` hides
  // every action until the run ends.
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  async function update() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    let toast: Toast | undefined;
    try {
      const result = await runUpdate({
        wanted: latest.data,
        folder: environment.supportPath,
        internal: environment.isDevelopment,
        confirm: () =>
          confirmAlert({
            icon: Icon.ArrowClockwise,
            title: UPDATE_WORDS.confirmTitle,
            message: UPDATE_WORDS.confirmMessage,
            primaryAction: { title: UPDATE_WORDS.action, style: Alert.ActionStyle.Default },
          }),
        started: async () => {
          setProblem(undefined);
          setProgress("working");
          toast = await showToast({ style: Toast.Style.Animated, title: UPDATE_WORDS.updating });
        },
        onProgress: (next) => {
          setProgress(next);
          if (toast) toast.message = progressFigure(next);
        },
      });
      if (result.outcome === "cancelled") return;
      if (result.outcome === "stopped") {
        setProblem({ line: result.line, next: result.next, dmg: result.dmg });
        if (toast) {
          toast.style = Toast.Style.Failure;
          toast.title = result.line;
        }
        return;
      }
      if (toast) {
        toast.style = Toast.Style.Success;
        toast.title = UPDATE_WORDS.ready(result.version);
        toast.message = undefined;
      }
      onDone();
    } finally {
      running.current = false;
      setProgress(undefined);
      setBusy(false);
    }
  }

  const figure = progressFigure(progress);
  const body = progress
    ? `**${UPDATE_WORDS.updating}**${figure ? ` ${figure}` : ""}`
    : problem
      ? problem.line
      : UPDATE_WORDS.line(command);
  return (
    <Detail
      navigationTitle="Mint"
      isLoading={Boolean(progress) || latest.isLoading}
      markdown={`${IMAGE}\n\n## ${UPDATE_WORDS.title(latest.data)}\n\n${body}`}
      actions={
        <ActionPanel>
          {busy ? null : problem?.next === "open-mint" ? (
            <Action title="Open Mint" icon={Icon.AppWindow} onAction={() => openMint()} />
          ) : problem?.next === "open-dmg" && problem.dmg ? (
            <Action title="Open Mint Installer" icon={Icon.Box} onAction={() => open(problem.dmg!)} />
          ) : (
            <Action title={UPDATE_WORDS.action} icon={Icon.ArrowClockwise} onAction={update} />
          )}
          {busy ? null : <Action title="Check Again" icon={Icon.ArrowClockwise} onAction={onDone} />}
        </ActionPanel>
      }
    />
  );
}
