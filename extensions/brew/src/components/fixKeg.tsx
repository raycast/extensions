/**
 * One old version Homebrew can't delete: why, the exact commands, one button.
 * The page shows the commands and macOS asks for a password, so there is no
 * second confirmation.
 */

import { useEffect, useRef, useState } from "react";
import { Action, ActionPanel, Detail, Icon, Keyboard, popToRoot, showToast, Toast, useNavigation } from "@raycast/api";
import {
  brewFixKegs,
  brewKegFixCommands,
  codeBlock,
  ensureError,
  isAbortError,
  escapeMarkdown,
  showActionToast,
  showBrewFailureToast,
  type BlockedKeg,
} from "../utils";
import { useTerminalApp } from "../utils/terminal";

function reason(keg: BlockedKeg): string {
  const name = escapeMarkdown(keg.name);
  if (keg.fromRootService) {
    return `Starting the ${name} service with \`sudo brew services\` gave root ownership of its program files. Your account can't delete them.`;
  }
  if (keg.ownedByRoot) return "Some of its files are owned by root. Your account can't delete them.";
  return "Your account doesn't have permission to delete some of its files.";
}

export function FixKeg(props: {
  kegs: BlockedKeg[];
  /** Holds the list's lock for the whole fix. False if a cleanup or an upgrade has it. */
  exclusively: (task: () => Promise<void>) => Promise<boolean>;
  onChanged: () => void;
}) {
  const { kegs, exclusively, onChanged } = props;
  const [keg] = kegs;
  const several = kegs.length > 1;
  const { pop } = useNavigation();
  const { terminalName, terminalIcon, runCommandInTerminal } = useTerminalApp();
  const [isFixing, setIsFixing] = useState(false);
  const [failed, setFailed] = useState(false);
  const fixing = useRef(false);
  const abort = useRef<AbortController | undefined>(undefined);
  const left = useRef(false);

  // Going back stops the fix: it must not carry on to the removal unseen.
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      abort.current?.abort();
    };
  }, []);

  const versions = kegs.map((each) => each.version).join(", ");
  const title = `${keg.name} ${versions}`;
  const commands = brewKegFixCommands(kegs);
  // An unused dependency only gets its permissions back: uninstalling it is for the list to confirm.
  const words = keg.dependency
    ? { action: "Fix Permissions", doing: `Fixing ${title}…`, done: `Fixed ${title}`, failed: `Couldn't Fix ${title}` }
    : {
        action: "Fix and Clean Up",
        doing: `Cleaning up ${title}…`,
        done: `Cleaned up ${title}`,
        failed: `Couldn't Clean Up ${title}`,
      };

  const fix = async () => {
    if (fixing.current) return;
    if (await exclusively(runFix)) return;
    await showToast({
      style: Toast.Style.Failure,
      title: "Homebrew Is Busy",
      message: "Try again when the current cleanup or upgrade finishes.",
    });
  };

  const runFix = async () => {
    fixing.current = true;
    setIsFixing(true);
    const toast = showActionToast({ title: words.doing, cancelable: true });
    abort.current = toast.abort;
    try {
      await brewFixKegs(kegs, toast.abort?.signal);
      await toast.showSuccessHUD(words.done);
      pop();
    } catch (err) {
      if (isAbortError(err)) {
        if (left.current) toast.hide(); // Cancel hides its own toast; going back does not
        return;
      }
      setFailed(true);
      await showBrewFailureToast(words.failed, ensureError(err));
    } finally {
      abort.current = undefined;
      fixing.current = false;
      setIsFixing(false);
      onChanged(); // a failed or canceled attempt can still have changed files
    }
  };

  const markdown = [
    `# ${escapeMarkdown(title)} ${keg.ownedByRoot ? `${several ? "are" : "is"} owned by root` : "can't be deleted"}`,
    failed ? "**The fix failed.** Choose Copy Logs on the toast to see why." : "",
    reason(keg),
    commands.length > 0 ? codeBlock(commands.join("\n"), "sh") : "",
    keg.dependency
      ? "This only changes the owner. No other package needs this one, so the list then offers to uninstall it."
      : `This changes the owner of ${several ? "these old versions" : "this old version"}. Homebrew then cleans up outdated downloads of ${escapeMarkdown(keg.name)} and any old versions that no other package needs. The version in use isn't changed.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return (
    <Detail
      navigationTitle="Fix Permissions"
      isLoading={isFixing}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Package" text={keg.name} />
          <Detail.Metadata.Label
            title={`${keg.dependency ? "Version" : "Old version"}${several ? "s" : ""}`}
            text={versions}
          />
          <Detail.Metadata.Label title="Blocked folder" text={keg.folder} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {!isFixing && (
              <Action
                title={words.action}
                icon={Icon.Hammer}
                style={keg.dependency ? undefined : Action.Style.Destructive}
                onAction={fix}
              />
            )}
          </ActionPanel.Section>
          {/* Second, under ⌘⏎, goes an action that changes nothing. */}
          <ActionPanel.Section>
            <Action.CopyToClipboard
              title="Copy Commands"
              content={commands.join("\n")}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
            <Action.ShowInFinder path={keg.path} shortcut={Keyboard.Shortcut.Common.Open} />
          </ActionPanel.Section>
          {!isFixing && commands.length > 0 && (
            <ActionPanel.Section>
              <Action
                title={`Run Fix in ${terminalName}`}
                icon={terminalIcon}
                style={keg.dependency ? undefined : Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.OpenWith}
                onAction={async () => {
                  // the list underneath is out of date from here on
                  if (await runCommandInTerminal(commands.join(" && "))) await popToRoot();
                }}
              />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}
