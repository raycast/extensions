// Actions for a remote machine that several screens share.
import { Action, Alert, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { run } from "../core/proc";
import type { Hello } from "../remote/collect.sh";
import { HELPER_FOLDER, type HelperResult } from "../remote/helper.sh";
import { type Target, sshUrl } from "../remote/target";
import type { Status } from "../sources/live";
import { installHelper, removeHelper } from "../sources/ssh";
import { type Step, approveStep } from "./blocked";
import { HELPER } from "./helper";

const SAY: Record<HelperResult, string> = {
  installed: "",
  removed: "",
  "not-mac": "Not a Mac",
  "no-folder": "Cannot write Library",
  damaged: "Damaged copy, try again",
  "cannot-run": "Cannot run on that Mac",
  unknown: "No clear answer",
};

export async function install(target: Target, update: boolean, onDone: () => void) {
  const verb = update ? "Update" : "Install";
  const ok = await confirmAlert({
    title: `${verb} helper on ${target.name}?`,
    message:
      `This copies one small program to ~/${HELPER_FOLDER} on ${target.name}. It adds temperatures, fans, power, clock ` +
      "speeds and the load of each core. It runs only while you are watching, without admin rights, and you can remove it here.",
    icon: Icon.Download,
    primaryAction: { title: `${verb} Helper` },
  });
  if (!ok) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Installing helper…" });
  const fail = (message: string) => {
    toast.style = Toast.Style.Failure;
    toast.title = "The helper was not installed";
    toast.message = message;
  };
  const [file, sum] = await Promise.all([
    run("/usr/bin/base64", ["-i", HELPER], 10_000),
    run("/usr/bin/shasum", ["-a", "256", HELPER], 10_000),
  ]);
  if (file.code !== 0 || sum.code !== 0) return fail("It could not be read on this Mac");
  const r = await installHelper(target, { base64: file.stdout, sha256: sum.stdout.slice(0, 64) });
  if (r !== "installed") return fail(typeof r === "string" ? SAY[r] : r.title);
  toast.style = Toast.Style.Success;
  toast.title = `Installed helper on ${target.name}`;
  onDone();
}

async function remove(target: Target, onDone: () => void) {
  const ok = await confirmAlert({
    title: `Remove helper from ${target.name}?`,
    message: `Deletes ~/${HELPER_FOLDER}. ${target.name} stays in Statglass with fewer readings.`,
    icon: Icon.Trash,
    primaryAction: { title: "Remove Helper", style: Alert.ActionStyle.Destructive },
  });
  if (!ok) return;
  const toast = await showToast({ style: Toast.Style.Animated, title: "Removing helper…" });
  const r = await removeHelper(target);
  const done = r === "removed";
  toast.style = done ? Toast.Style.Success : Toast.Style.Failure;
  toast.title = done ? `Removed helper from ${target.name}` : "Helper not removed";
  toast.message = done ? undefined : typeof r === "string" ? SAY[r] : r.title;
  if (done) onDone();
}

/** Only for a Mac, and only once it has answered. */
export function HelperAction({ target, hello, onDone }: { target: Target; hello?: Hello; onDone: () => void }) {
  if (hello?.system !== "Darwin") return null;
  if (hello.helper === "current")
    return (
      <Action
        title="Remove Helper…"
        icon={Icon.Trash}
        style={Action.Style.Destructive}
        onAction={() => remove(target, onDone)}
      />
    );
  const update = hello.helper === "outdated";
  return (
    <Action
      title={update ? "Update Helper…" : "Install Helper…"}
      icon={Icon.Download}
      onAction={() => install(target, update, onDone)}
    />
  );
}

/** Opens the app the user chose for ssh links, normally Terminal. */
async function openTerminal(target: Target) {
  const r = await run("/usr/bin/open", [sshUrl(target)], 10_000);
  if (r.code !== 0) await showToast({ style: Toast.Style.Failure, title: "No app opens SSH links" });
}

export const TerminalAction = ({ target }: { target: Target }) => (
  <Action
    title="Open in Terminal"
    icon={Icon.Terminal}
    shortcut={{ modifiers: ["cmd", "shift"], key: "t" }}
    onAction={() => openTerminal(target)}
  />
);

/** The one thing that gets a stuck connection going again, or nothing when waiting is all there is to do. */
export function fixStep(target: Target, status: Status): Step | undefined {
  if (status.kind === "approval") return approveStep(status.url);
  if (status.kind === "failed" && status.problem.kind === "host-key")
    return { title: "Open in Terminal to Trust", icon: Icon.Terminal, run: () => openTerminal(target) };
  return undefined;
}

export function FixAction({ target, status, onEdit }: { target: Target; status: Status; onEdit?: () => void }) {
  const step = fixStep(target, status);
  if (step) return <Action title={step.title} icon={step.icon} onAction={() => void step.run()} />;
  if (onEdit && status.kind === "failed" && /^(auth|username)$/.test(status.problem.kind))
    return <Action title="Edit Machine…" icon={Icon.Pencil} onAction={onEdit} />;
  return null;
}
