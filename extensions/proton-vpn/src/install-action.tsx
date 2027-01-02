import { Action, confirmAlert, environment, Icon, showToast, Toast } from "@raycast/api";
import { useRef } from "react";
import { withChangeLock } from "./changes";
import { canInstallClient, installClient, requestDeveloperTools } from "./install";
import { loadSetup } from "./control";
import { brand } from "./route";
import type { Report } from "./status";

const prompts = {
  tools: {
    action: "Get Apple Command Line Tools",
    title: "Open Apple’s Command Line Tools Installer?",
    confirm: "Open Installer",
    message: "macOS will ask you to approve the download.",
    progress: "Opening Apple’s installer…",
    failureTitle: "Tools installer unavailable",
    failure: "Check Software Update.",
  },
  install: {
    action: "Install with Homebrew",
    title: "Install the Proton VPN CLI?",
    confirm: "Install CLI",
    message:
      "Continue only if you trust Steve Lacey’s unofficial formula. Homebrew will install the CLI and its dependencies. You’ll set up the privileged helper and sign in separately.",
    progress: "Installing Proton VPN CLI…",
    failureTitle: "Couldn’t verify CLI installation",
    failure: "Press ⌘R to check the CLI.",
  },
};

export function InstallAction({
  report,
  command,
  retry,
  onBusyChange,
}: {
  report: Report;
  command?: string;
  retry: () => Promise<Report>;
  onBusyChange: (busy: boolean) => void;
}) {
  const busy = useRef(false);
  const { step, executable } = report;
  if (report.pending || (step !== "install" && step !== "tools")) return null;
  if (!canInstallClient()) return null;
  const prompt = prompts[step];
  return (
    <Action
      title={prompt.action}
      icon={Icon.Download}
      onAction={async () => {
        if (busy.current) return;
        busy.current = true;
        try {
          if (
            !(await confirmAlert({
              icon: { source: Icon.Download, tintColor: brand },
              title: prompt.title,
              message: [prompt.message, command].filter(Boolean).join("\n\n"),
              primaryAction: { title: prompt.confirm },
            }))
          )
            return;

          onBusyChange(true);
          const toast = await showToast({
            style: Toast.Style.Animated,
            title: prompt.progress,
            message: "Keep Raycast open.",
          });
          const changed = async () => {
            await retry();
            toast.title = "Setup changed";
            toast.message = "Review the refreshed steps.";
            toast.style = Toast.Style.Failure;
          };
          try {
            if (step === "install") {
              const outcome = await withChangeLock(environment.supportPath, async (fd) => {
                const current = await loadSetup();
                if (current.step !== step || current.executable !== executable || !current.executable) return "changed";
                const cleanExit = await installClient(current.executable, fd);
                // Homebrew can finish with a relinking warning despite a usable install.
                const checked = await loadSetup();
                return { cleanExit, checked };
              });
              if (outcome === "busy") {
                toast.style = Toast.Style.Failure;
                toast.title = "Another operation is pending";
                toast.message = "Check Connection Status.";
                return;
              }
              if (outcome === "changed") return await changed();
              const fresh = await retry();
              if (
                outcome === "unverified" ||
                !outcome.checked.status ||
                !fresh.status ||
                outcome.checked.executable !== fresh.executable
              )
                throw new Error("Client unavailable");
              toast.style = Toast.Style.Success;
              toast.title = outcome.cleanExit ? "Proton VPN CLI detected" : "CLI detected with a warning";
              toast.message = outcome.cleanExit
                ? fresh.step
                  ? "Continue setup."
                  : "Open Connection Status."
                : "Review the setup checks.";
              return;
            }
            const current = await loadSetup();
            if (current.pending || current.step !== step || current.executable !== executable) {
              return await changed();
            }
            await requestDeveloperTools();
            toast.style = Toast.Style.Success;
            toast.title = "Finish installing the tools in macOS";
            toast.message = "Then press ⌘R here.";
          } catch {
            toast.style = Toast.Style.Failure;
            toast.title = prompt.failureTitle;
            toast.message = prompt.failure;
          }
        } finally {
          busy.current = false;
          onBusyChange(false);
        }
      }}
    />
  );
}
