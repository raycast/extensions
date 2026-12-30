import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  type Image,
  Keyboard,
  List,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { type ReactNode, useState } from "react";
import { loadSetup, openCommand, openStatus } from "./control";
import {
  canCopyCommand,
  setupChecks,
  stepCheck,
  commands as targets,
  type CheckId,
  type SetupHint,
  type setupPage,
} from "./onboarding";
import { InstallAction } from "./install-action";
import { NoMatches, useListFilter } from "./no-matches";
import { formula } from "./install";
import { success } from "./route";
import type { Report, Step } from "./status";
import { appearance, attention, drawRoute, plain, quiet, tint } from "./ui";

const source = "https://github.com/stevelacey/proton-vpn-cli-macos";
const terminal = "/System/Applications/Utilities/Terminal.app";
const risks =
  "Setup installs a root-owned helper and a persistent rule that lets any process under your Mac account run it as root without a password. Both remain if you remove the extension.";
const credentials =
  "Run this command in a new Terminal window from your home folder. Enter your Mac password, Proton login, and any two-factor code only in Terminal. Then press **⌘R** here.";
const privacy =
  "By default, the CLI sends crash reports to its maintainer’s Sentry project. Reports can include sensitive diagnostic data.\n\n**Disconnect before turning reports off.** While connected, this command can restart the CLI’s automatic reconnect process.";
const recovery =
  "After an interruption, wait for the CLI to finish, then refresh. Check Tailscale and DNS before trying again.\n\nIf you’re still offline, use the CLI’s support resources. Avoid resetting system-wide DNS or firewall rules.";

type Guide = { title: string; message: string; command?: string; action?: string };
const guides: Record<Step, Guide> = {
  brew: {
    title: "Install Homebrew",
    message:
      "You’ll need Homebrew to install the unofficial CLI and its dependencies. Follow the instructions on the Homebrew website, then press **⌘R** here.",
  },
  unsupported: {
    title: "Apple Silicon Required",
    message:
      "New CLI installations require Apple Silicon. A dependency no longer provides Intel Mac builds.\n\nIf a compatible CLI is already installed with Homebrew, check your Homebrew links and press **⌘R**.",
  },
  tools: {
    title: "Get Command Line Tools",
    message:
      "Homebrew needs Apple’s tools to build the CLI. Approve the download in macOS. When installation finishes, press **⌘R** here.\n\nIf the tools are already installed, check your active Xcode selection.",
  },
  install: {
    title: "Install the CLI",
    message:
      "Homebrew will install Steve Lacey’s unofficial macOS client. Review the command before you confirm. You’ll need a Proton account to sign in.",
    command: `install ${formula}`,
    action: "Copy Installation Command",
  },
  conflict: {
    title: "Check the CLI Installation",
    message:
      "Raycast found `protonvpn` but couldn’t verify that Homebrew installed it from Steve Lacey’s tap. Raycast hasn’t run it.\n\nCheck the formula, its Python environment, and the Homebrew links, then press **⌘R**.",
  },
  setup: {
    title: "Set Up the CLI Helper",
    message: risks,
    command: "setup",
    action: "Copy Setup Command",
  },
  repair: {
    title: "Review Updated Tools",
    message:
      "Homebrew tools have changed since setup. Review the updates, then disconnect and run setup again to update the helper’s copies.\n\n" +
      risks,
    command: "setup",
    action: "Copy Repair Command",
  },
  mismatch: {
    title: "Review Helper Mismatch",
    message:
      "The root helper differs from the active CLI. An update or an unexpected change can cause this. Raycast won’t copy a privileged command.\n\nReview the source and recent Homebrew updates. Only if you expected the change, disconnect the tunnel, run setup in Terminal, then press **⌘R**.",
  },
  review: {
    title: "Check the Helper",
    message:
      "Raycast couldn’t verify the helper or its tools. Check file ownership, permissions, and missing tools.\n\nReview the CLI’s installation and source before running any privileged command. Raycast won’t attempt repairs.",
  },
  account: {
    title: "Check CLI Sign-In",
    message:
      "Raycast found no local connection or settings data. You may still be signed in. If the CLI reports a locked Keychain, unlock it on your Mac.",
    command: "signin --help",
    action: "Copy Sign-In Help Command",
  },
  privacy: {
    title: "Review Crash Reporting",
    message: privacy,
    command: "config set anonymous-crash-reports off",
    action: "Copy Command to Turn Off Crash Reporting",
  },
};

// The checklist rows. Guides replace the text of whatever still needs work.
const checks: Record<CheckId, { title: string; icon: Icon; done: string; later: string }> = {
  homebrew: {
    title: "Homebrew",
    icon: Icon.Box,
    done: "Raycast found your Homebrew installation.",
    later: "",
  },
  tools: {
    title: "Command Line Tools",
    icon: Icon.Hammer,
    done: "Apple’s Command Line Tools are available to Homebrew.",
    later: "Homebrew needs Apple’s tools to build the CLI. Raycast checks for them after Homebrew is installed.",
  },
  cli: {
    title: "Proton VPN CLI",
    icon: Icon.Terminal,
    done: "Raycast verified Steve Lacey’s unofficial CLI in Homebrew. The official app manages a separate tunnel.",
    later: "Homebrew installs Steve Lacey’s unofficial CLI. Raycast asks before installing anything.",
  },
  helper: {
    title: "CLI Helper",
    icon: Icon.Key,
    done: "The installed helper matches the CLI. Raycast can’t check whether your account can run it.\n\n" + risks,
    later: risks,
  },
  signin: {
    title: "Sign-In",
    icon: Icon.Person,
    done: "",
    later: "You sign in with your Proton account in Terminal. Raycast never asks for a password or two-factor code.",
  },
  reports: {
    title: "Crash Reporting",
    icon: Icon.Bug,
    done: "**CLI crash reporting is off.**",
    later: "The CLI sends crash reports to its maintainer by default. You can turn them off after signing in.",
  },
};
const keywords: Record<string, string[]> = {
  cli: ["install", "homebrew", "version"],
  helper: ["setup", "repair", "permissions"],
  signin: ["login", "account", "keychain"],
  reports: ["privacy", "sentry"],
  recovery: ["troubleshoot", "dns", "tailscale"],
};
const unconfirmed =
  "Raycast can’t verify sign-in from local files.\n\nIf you’re signed out, sign in through the CLI in Terminal. If the CLI reports a locked Keychain, unlock it on your Mac.";

export type SetupPage = Exclude<ReturnType<typeof setupPage>, { guide: Step }>;

export function Setup({
  report,
  retry,
  hint,
  isLoading,
  page,
  checking,
}: {
  report: Report;
  retry?: () => Promise<Report>;
  hint?: SetupHint;
  isLoading?: boolean;
  // A result to show instead of the next guide.
  page?: SetupPage;
  checking?: boolean;
}) {
  const { pop } = useNavigation();
  const filter = useListFilter();
  const [working, setWorking] = useState(false);
  const busy = isLoading || working;
  const { step, status } = report;

  // A command is only offered for the report it was shown with.
  const commandFor = (shown: Report) => {
    const guide = shown.step && guides[shown.step];
    return guide?.command && canCopyCommand(shown, shown) ? shown.executable + " " + guide.command : undefined;
  };
  async function copyCommand(shown: Report, openTerminal: boolean) {
    if (busy) return;
    setWorking(true);
    let copied = false;
    try {
      const command = commandFor(shown);
      if (!command || !canCopyCommand(shown, await loadSetup())) {
        await showToast({ style: Toast.Style.Failure, title: "Setup changed", message: "Press ⌘R before copying." });
        return;
      }
      await Clipboard.copy(command);
      copied = true;
      if (openTerminal) await open(terminal);
      await showToast({
        style: Toast.Style.Success,
        title: "Command copied",
        message: openTerminal ? "Paste it in Terminal." : undefined,
      });
    } catch {
      await showFailureToast(new Error(copied ? "Open Terminal manually." : "Check again with ⌘R."), {
        title: copied ? "Command copied, but Terminal didn’t open" : "Couldn’t copy command",
      });
    } finally {
      setWorking(false);
    }
  }

  function guideText(shown: Report) {
    const guide = guides[shown.step!];
    const command = commandFor(shown);
    const parts: string[] = [];
    if (report.pending && ["brew", "tools", "install", "setup", "repair"].includes(shown.step!))
      parts.push("**Wait for the pending change to finish.** Press **⌘R** to check again before continuing.");
    else if (shown.step === "account" && hint === "expired")
      parts.push(
        "Your session may have expired. Sign in again with the CLI. Enter your credentials and any two-factor code only in Terminal.",
      );
    else if (shown.step === "account" && (hint === "signin" || status?.state))
      parts.push("The CLI may need you to sign in. Enter your credentials and any two-factor code only in Terminal.");
    else if ((shown.step === "setup" || shown.step === "repair") && !command && !report.pending)
      parts.push(
        status?.state && status.state !== "Disconnected"
          ? "**Disconnect before running setup.** Review the current tunnel in Connection Status, then press **⌘R**."
          : "**Close the official Proton VPN app before running setup.** Then press **⌘R**.",
        risks,
      );
    else parts.push(guide.message);
    if (command) {
      parts.push(`\`${command}\``);
      if (shown.step !== "install")
        parts.push(
          shown.step === "setup" || shown.step === "repair"
            ? credentials
            : shown.step === "account"
              ? "This command only shows sign-in help. Follow the instructions in Terminal to sign in, then press **⌘R** here."
              : "Run this command in Terminal, then press **⌘R** here.",
        );
    }
    if (shown.step === "brew" || shown.step === "install") parts.push("### Before CLI setup", risks);
    return parts.join("\n\n");
  }

  const refresh = retry ? (
    <Action
      title="Check Again"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={() => {
        if (!checking && !busy) return retry();
      }}
    />
  ) : (
    <Action
      title="Go Back and Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={pop}
    />
  );
  const locate = report.pending && <Action.ShowInFinder title="Locate Change Lock" path={report.pending} />;
  const links = (
    <ActionPanel.Section title="Help">
      {step === "brew" && (
        <Action.OpenInBrowser title="Open Homebrew Installation Guide" url="https://docs.brew.sh/Installation" />
      )}
      {(step === "install" || step === "conflict" || step === "unsupported") && (
        <Action.OpenInBrowser
          title="Review Homebrew Formula"
          url="https://github.com/stevelacey/homebrew-tap/blob/main/Formula/proton-vpn-cli.rb"
        />
      )}
      <Action.OpenInBrowser title="View CLI Source" url={source} />
      <Action.Open title="Open Terminal" icon={Icon.Terminal} target={terminal} />
    </ActionPanel.Section>
  );
  const commands = (shown: Report) =>
    commandFor(shown) && (
      <>
        {shown.step !== "install" && (
          <Action
            title="Copy Command and Open Terminal"
            icon={Icon.Terminal}
            onAction={() => copyCommand(shown, true)}
          />
        )}
        <Action
          title={guides[shown.step!].action ?? "Copy Command"}
          icon={Icon.Clipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={() => copyCommand(shown, false)}
        />
      </>
    );
  const panel = (own?: ReactNode) =>
    checking || busy ? undefined : (
      <ActionPanel>
        <ActionPanel.Section>
          {own}
          {refresh}
          {locate}
          {page && page.target !== "connection-status" && (
            <Action title="Open Connection Status" icon={Icon.Heartbeat} onAction={openStatus} />
          )}
        </ActionPanel.Section>
        {links}
      </ActionPanel>
    );
  const row = (
    id: string,
    title: string,
    icon: Image.ImageLike,
    body: string,
    own?: ReactNode,
    heading: string | null = title,
  ) => (
    <List.Item
      key={id}
      id={id}
      title={title}
      keywords={keywords[id === "lead" && step && !page ? stepCheck[step] : id]}
      icon={icon}
      detail={<List.Item.Detail markdown={heading ? `### ${heading}\n\n${body}` : body} />}
      actions={panel(own)}
    />
  );

  if (checking)
    return (
      <List {...filter} isLoading isShowingDetail searchBarPlaceholder="Filter setup steps…">
        {row("lead", "Checking Setup…", appearance.Connecting, drawRoute({ state: "Loading" }), undefined, null)}
      </List>
    );

  const target = page?.target;
  const run =
    target && ["quick-connect", "disconnect", "reconnect", "toggle-vpn", "connect-to-favorite"].includes(target)
      ? "Run "
      : "Open ";
  const next = page ? undefined : step;
  // These need a review before anything can continue.
  const warns = !!next && ["conflict", "unsupported", "mismatch", "review", "repair"].includes(next);
  const lead = page
    ? row(
        "lead",
        page.title,
        page.ready ? appearance.Connected : attention,
        page.message,
        target && <Action title={run + targets[target]} icon={Icon.ArrowRight} onAction={() => openCommand(target)} />,
        page.ready ? run + targets[page.target] : page.title,
      )
    : next &&
      row(
        "lead",
        guides[next].title,
        warns ? attention : tint(Icon.ArrowRightCircle),
        guideText(report),
        <>
          {next === "brew" && <Action.OpenInBrowser title="Open Homebrew Website" url="https://brew.sh" />}
          {retry && (
            <InstallAction report={report} command={commandFor(report)} retry={retry} onBusyChange={setWorking} />
          )}
          {commands(report)}
        </>,
      );

  const list = setupChecks(report).filter(({ id }) => !next || stepCheck[next] !== id);
  const check = ({ id, state }: (typeof list)[number]) => {
    const { title, icon, done, later } = checks[id];
    if (id === "reports" && status && state !== "done") {
      const shown: Report = { ...report, step: "privacy" };
      const value = status.reports === true ? "On" : "Not confirmed";
      return row(
        id,
        title,
        state === "todo" ? tint(Icon.Info) : quiet(icon),
        `**${value}.** ${guideText(shown)}`,
        commands(shown),
      );
    }
    if (id === "signin" && state !== "later") {
      const shown: Report = { ...report, step: "account" };
      const command = commandFor(shown);
      return row(
        id,
        title,
        quiet(Icon.QuestionMarkCircle),
        unconfirmed + (command ? `\n\nRun this in Terminal for sign-in help.\n\n\`${command}\`` : ""),
        commands(shown),
      );
    }
    if (id === "helper" && state === "todo" && step && stepCheck[step] === "helper")
      return row(id, title, attention, guideText(report));
    const version = id === "cli" && report.version ? `**Version ${plain(report.version)}.** ` : "";
    return state === "done"
      ? row(id, title, { source: Icon.CheckCircle, tintColor: success }, version + done)
      : row(id, title, quiet(icon), later);
  };
  const upNext = list.filter(({ state }) => state === "later");
  const checked = list.filter(({ state }) => state !== "later");

  return (
    <List
      {...filter}
      navigationTitle={retry ? undefined : "Setup and Privacy"}
      isLoading={busy}
      isShowingDetail
      searchBarPlaceholder="Filter setup steps…"
    >
      {!!filter.searchText && (
        <NoMatches
          title="No Matching Steps"
          description="Try “helper”, “sign-in”, “privacy”, or “recovery”."
          onClear={() => filter.onSearchTextChange("")}
        >
          {!busy && refresh}
        </NoMatches>
      )}
      {lead && (
        <List.Section title={page?.ready ? "Ready" : page || warns ? "Needs Attention" : "Next Step"}>
          {lead}
        </List.Section>
      )}
      {!page && (report.pending || (report.officialApp && step !== "setup" && step !== "repair")) && (
        <List.Section title="Needs Attention">
          {report.pending &&
            row(
              "pending",
              "VPN Change Pending",
              attention,
              "Wait for the CLI to finish, then refresh. If the warning remains, open **Connection Status** and choose **Review Interrupted Change**.",
            )}
          {report.officialApp &&
            step !== "setup" &&
            step !== "repair" &&
            row(
              "app",
              "Official App Running",
              attention,
              "The official app manages a separate VPN connection. Quit it before connecting with the CLI.",
            )}
        </List.Section>
      )}
      {upNext.length > 0 && <List.Section title="Up Next">{upNext.map(check)}</List.Section>}
      {checked.length > 0 && <List.Section title="Checks">{checked.map(check)}</List.Section>}
      <List.Section title="Help">{row("recovery", "Recovery", quiet(Icon.WrenchScrewdriver), recovery)}</List.Section>
    </List>
  );
}
