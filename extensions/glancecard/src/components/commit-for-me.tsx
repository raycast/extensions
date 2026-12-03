// "… for Me": the setup committed to the viewer's profile repository and run once, for whoever lets
// the extension write. A confirmation lists every file first: nothing is written without it.
import { Action, ActionPanel, Detail, Icon, Toast, confirmAlert, showToast, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState, type ReactNode } from "react";
import { forgetWriteToken, writeToken, writesWithToken } from "../lib/github";
import { useSetupStatus } from "../lib/hooks";
import {
  WriteError,
  WrongAccountError,
  apply,
  explainWriteError,
  prepare,
  runStatus,
  type Applied,
  type Intent,
  type Prepared,
  type Run,
} from "../lib/write";

type Changes = Omit<Intent, "repo">;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Markdown's code marks, which an alert or a toast would show as they are. */
const plain = (s: string) => s.replace(/`/g, "");

/** Commits the changes to `repo` after the viewer confirms the list of files, then follows the run they start. */
export function CommitForMe({
  title,
  repo,
  changes,
  extra,
}: {
  title: string;
  repo: string;
  /** The changes, or how to build them when that needs GitHub (a release's commit). */
  changes: Changes | (() => Promise<Changes>);
  extra?: ReactNode;
}) {
  const { push } = useNavigation();
  return (
    <Action
      title={title}
      icon={Icon.Stars}
      onAction={async () => {
        const toast = await showToast({ style: Toast.Style.Animated, title: `Reading ${repo}` });
        try {
          const intent = { repo, ...(typeof changes === "function" ? await changes() : changes) };
          const token = await writeToken();
          const prepared = await prepare(token, intent);
          if (prepared.branch && !prepared.writes.length) {
            // Nothing Glancecard can write: either it is all there, or what is left is the viewer's.
            toast.style = prepared.byHand.length ? Toast.Style.Failure : Toast.Style.Success;
            toast.title = prepared.byHand.length ? "Left to you" : "Nothing to commit";
            toast.message = prepared.byHand.length
              ? plain(prepared.byHand.join(" "))
              : `${repo} already has it this way`;
            return;
          }
          await toast.hide();
          const steps = [
            ...(prepared.branch ? [] : [`creates ${repo}, public, with a README`]),
            ...prepared.writes.map((w) => w.what),
            ...(prepared.run ? ["runs the workflow once"] : []),
          ];
          const confirmed = await confirmAlert({
            title: `Commit to ${repo}?`,
            message: steps.map((s) => `• ${plain(sentence(s))}`).join("\n"),
            primaryAction: { title: prepared.run ? "Commit and Run" : "Commit" },
          });
          if (!confirmed) return;
          toast.style = Toast.Style.Animated;
          toast.title = "Committing";
          await toast.show();
          const applied = await apply(token, prepared, (what) => {
            toast.title = what;
          });
          await toast.hide();
          push(<Committed prepared={prepared} applied={applied} token={token} extra={extra} />);
        } catch (error) {
          await toast.hide();
          // A refused or someone else's sign-in is forgotten, so the next try signs in anew.
          const badSignIn = (error instanceof WriteError && error.status === 401) || error instanceof WrongAccountError;
          if (badSignIn && !writesWithToken) await forgetWriteToken();
          await showFailureToast(explainWriteError(error, writesWithToken, repo), {
            title: "Could not commit to GitHub",
          });
        }
      }}
    />
  );
}

const RUN_LABEL: Record<string, string> = {
  queued: "queued",
  waiting: "waiting",
  pending: "waiting",
  requested: "queued",
  in_progress: "running",
};

/** The line about the run, as far as it is known. */
function runLine({ started, runError }: Applied, run: Run | null, error: string | undefined, expired: boolean): string {
  if (runError) {
    return `**The run** did not start (${runError}): the files are in, and the workflow runs on its schedule, or start it from the Actions tab.`;
  }
  if (!started) return "";
  if (started.id === null) return "**The run** has started: follow it in the Actions tab.";
  if (error) return `**The run**: could not follow it (${error}); see it in the Actions tab.`;
  if (!run) return "**The run**: starting…";
  if (run.status !== "completed") {
    return expired
      ? `**The run** is still ${RUN_LABEL[run.status] ?? run.status} after 12 minutes: follow it on GitHub.`
      : `**The run**: ${RUN_LABEL[run.status] ?? run.status}…`;
  }
  if (run.conclusion === "success") {
    return "**The run**: done. The cards are on GitHub, and on your profile once GitHub's image cache catches up.";
  }
  return `**The run**: ended with *${run.conclusion}*: open it on GitHub to see why.`;
}

/** What was committed, and the run it started, followed until it ends. */
function Committed({
  prepared,
  applied,
  token,
  extra,
}: {
  prepared: Prepared;
  applied: Applied;
  token: string;
  extra?: ReactNode;
}) {
  // The status is read again once there is something new to show, not while the run is queued.
  const { revalidate } = useSetupStatus({ execute: false });
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string>();
  const [expired, setExpired] = useState(false);
  const { repo } = prepared;
  const { started } = applied;
  const id = started?.id ?? null;
  const following = id !== null && run?.status !== "completed" && !error && !expired;

  useEffect(() => {
    if (id === null) {
      revalidate();
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    // The workflow allows itself 10 minutes; a little more, then the run is GitHub's to show.
    const until = Date.now() + 12 * 60000;
    const tick = async () => {
      try {
        const now = await runStatus(token, repo, id);
        if (stopped) return;
        if (now) setRun(now);
        if (now?.status === "completed") {
          revalidate();
          return;
        }
      } catch (e) {
        if (!stopped) {
          setError(e instanceof Error ? e.message : String(e));
          revalidate();
        }
        return;
      }
      if (stopped) return;
      if (Date.now() < until) timer = setTimeout(tick, 4000);
      else setExpired(true);
    };
    timer = setTimeout(tick, 2000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const markdown = [
    `# Committed to \`${repo}\``,
    prepared.writes.map((w) => `- ${sentence(w.what)}`).join("\n"),
    runLine(applied, run, error, expired),
    prepared.byHand.length ? `**Still by hand**:\n\n${prepared.byHand.map((s) => `- ${s}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Committed"
      isLoading={following}
      markdown={markdown}
      actions={
        <ActionPanel>
          {started ? <Action.OpenInBrowser title="Open Run on GitHub" url={run?.url ?? started.url} /> : null}
          <Action.OpenInBrowser title="Open Repository on GitHub" url={`https://github.com/${repo}`} />
          {extra}
        </ActionPanel>
      }
    />
  );
}
