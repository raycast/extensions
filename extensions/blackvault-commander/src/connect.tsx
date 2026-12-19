import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef } from "react";

const base = "https://commander.liquiditylabsstudio.com";
const endpoint = base + "/mcp";

export default function Connect() {
  const abortable = useRef<AbortController | null>(null);

  const { data, isLoading, revalidate } = usePromise(
    async () => {
      // The utils hook handles cancellation and refresh state together.
      // Capture this request's controller so an old timeout cannot abort a newer refresh.
      const controller = abortable.current;
      const timeout = setTimeout(() => controller?.abort(), 10000);
      try {
        const response = await fetch(base + "/healthz", {
          signal: controller?.signal,
          redirect: "error",
        });
        if (!response.ok) return "Service returned HTTP " + response.status;
        const health = await response.json();
        if (health?.ok !== true) return "Service did not pass its health check";
        if (health.productionReady !== true)
          return "Service is not marked production-ready";
        return "Service reachable";
      } catch {
        return controller?.signal.aborted
          ? "Health check timed out"
          : "Service could not be reached";
      } finally {
        clearTimeout(timeout);
      }
    },
    [],
    { abortable },
  );

  const status = data ?? "Checking the public health endpoint...";
  const markdown = [
    "# BlackVault Commander",
    "**" +
      status +
      "** — public service health only; this does not verify a paired device or OAuth session.",
    "Connect Raycast AI to computers you own or have permission to administer.",
    "## Connect using Raycast's native MCP client",
    "1. Copy the server URL using the action below.",
    "2. Search for **Install MCP Server** in Raycast.",
    "3. Set the name to **BlackVault Commander**, select HTTP transport and paste the URL.",
    "4. Select Dynamic OAuth and install. Sign in and review the requested permissions.",
    "5. Open **Manage MCP Servers** to verify the server is running. Use @blackvault-commander in Raycast AI.",
    "Raycast Pro and a BlackVault account with an authorized, paired Windows computer are required for MCP tool use. The Commander service has a separate free plan and optional paid plan.",
    "On supported Raycast mobile clients with native MCP settings, use the same server URL and OAuth. Check feature availability on your device.",
    "Only connect devices you have permission to administer. This extension never collects passwords or access tokens.",
  ].join("\n\n");

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard
            title="Copy MCP Server URL"
            content={endpoint}
          />
          <Action
            title="Refresh Service Status"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
          <Action.OpenInBrowser title="Open Commander Website" url={base} />
          <Action.OpenInBrowser
            title="Open Setup Guide"
            url={base + "/docs/mcp"}
          />
          <Action.OpenInBrowser
            title="Contact Support"
            url={base + "/support"}
          />
          <Action.OpenInBrowser
            title="View Privacy Notice"
            url={base + "/privacy"}
          />
        </ActionPanel>
      }
    />
  );
}
