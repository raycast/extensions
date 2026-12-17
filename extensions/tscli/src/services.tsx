import { Action, ActionPanel, Clipboard, Detail, Icon, List, showHUD } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { listServices } from "./api/tscli";
import { ErrorList } from "./components/ErrorList";
import { serviceUrl } from "./lib/format";
import { Service } from "./types";

/** COMPARISON #3 — Services (🟡 via tscli list services devices; URL logic mirrors official services.tsx). */
export default function Services() {
  const { data, isLoading, error, revalidate } = usePromise(() => listServices(), []);

  if (error) return <ErrorList error={error} onRetry={() => void revalidate()} originalTitle="Services" />;

  const services = data ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter services…">
      <List.Section title={`Services · ${services.length}`}>
        {services.map((svc) => (
          <ServiceRow key={svc.id || svc.resourceName} svc={svc} />
        ))}
        {!isLoading && services.length === 0 && (
          <List.Item
            title="No services visible"
            subtitle="Needs the Tailnet Services feature enabled and `services:read` scope (see docs/API-SCOPES.md)."
            icon={Icon.Info}
            actions={
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        )}
      </List.Section>
    </List>
  );
}

function ServiceRow({ svc }: { svc: Service }) {
  const title = svc.displayName || svc.resourceName || svc.id;
  const url = serviceUrl(svc);
  const firstAddr = svc.hosts[0]?.addresses[0];

  const markdown = () =>
    [
      `# ${title}`,
      svc.description ? `\n${svc.description}\n` : "",
      `- Resource: \`${svc.resourceName}\``,
      `- Visibility: ${svc.visibility ?? "—"}`,
      `- Hosts:`,
      ...svc.hosts.map(
        (h) =>
          `  - \`${h.nodeId ?? "?"}\` → ${(h.addresses || []).join(", ")}${h.ports?.length ? ` :${h.ports.join("/")}` : ""}`,
      ),
    ].join("\n");

  return (
    <List.Item
      title={title}
      subtitle={[svc.visibility, firstAddr, url].filter(Boolean).join(" · ") || svc.resourceName}
      accessories={[{ text: url ? "URL available" : (firstAddr ?? "no address") }]}
      icon={url ? Icon.Globe : Icon.Circle}
      keywords={[svc.resourceName, svc.description ?? "", ...svc.hosts.flatMap((h) => h.addresses)]}
      actions={
        <ActionPanel>
          <Action.Push title="Service Detail" icon={Icon.Eye} target={<Detail markdown={markdown()} />} />
          {url && <Action.OpenInBrowser url={url} title="Open Service" icon={Icon.Globe} />}
          {firstAddr && (
            <Action
              title="Copy IP Address"
              icon={Icon.Network}
              onAction={async () => {
                await Clipboard.copy(firstAddr);
                await showHUD(`Copied ${firstAddr}`);
              }}
            />
          )}
          <Action
            title="Copy Resource Name"
            icon={Icon.Clipboard}
            onAction={async () => {
              await Clipboard.copy(svc.resourceName);
              await showHUD("Copied resource name");
            }}
          />
        </ActionPanel>
      }
    />
  );
}
