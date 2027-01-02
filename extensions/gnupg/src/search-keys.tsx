import { Action, ActionPanel, Clipboard, Color, Icon, List, showToast, Toast } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { PublicKeyDetail } from "./components/PublicKeyDetail";
import { gpgConfig } from "./lib/config";
import { formatFingerprint, shortKeyId } from "./lib/gpg";
import { exportPublicKey, Key, listKeys, searchKeywords, trustLabel } from "./lib/keys";

function keyMarkdown(key: Key): string {
  const lines = [
    `## ${key.name}`,
    key.email ? `**${key.email}**` : "",
    "",
    key.trust === "ultimate" || key.trust === "full"
      ? `Certified (${trustLabel(key.trust).toLowerCase()}).`
      : `**${trustLabel(key.trust)}** — this key has no trusted certification yet.`,
  ];

  return lines.filter(Boolean).join("\n");
}

export default function SearchKeys() {
  const { data: keys, isLoading, error, revalidate } = usePromise(listKeys, [gpgConfig()]);
  const [showDetail, setShowDetail] = useState(true);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail}
      searchBarPlaceholder="Search by name, email, or fingerprint"
    >
      <List.EmptyView
        icon={Icon.Key}
        title={error ? "Could Not Read Your Keyring" : "No Keys Found"}
        description={
          error
            ? error.message
            : "Import a key with `gpg --import`, or create one with `gpg --full-generate-key`, then refresh."
        }
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
            <Action.CopyToClipboard title="Copy Install Command" content="brew install gnupg" icon={Icon.Terminal} />
          </ActionPanel>
        }
      />
      {(keys ?? []).map((key) => (
        <List.Item
          key={key.fingerprint}
          title={key.name}
          subtitle={key.email}
          icon={{ source: Icon.Key, tintColor: key.hasSecret ? Color.Blue : Color.SecondaryText }}
          keywords={searchKeywords(key)}
          accessories={[
            ...(key.isExpired ? [{ tag: { value: "Expired", color: Color.Red } }] : []),
            ...(key.hasSecret ? [{ tag: { value: "Secret", color: Color.Orange } }] : []),
          ]}
          detail={
            <List.Item.Detail
              markdown={keyMarkdown(key)}
              metadata={
                <List.Item.Detail.Metadata>
                  <List.Item.Detail.Metadata.Label title="Fingerprint" text={formatFingerprint(key.fingerprint)} />
                  <List.Item.Detail.Metadata.Separator />
                  <List.Item.Detail.Metadata.Label
                    title="Algorithm"
                    text={`${key.algorithm}${key.bits ? ` ${key.bits}` : ""}`}
                  />
                  <List.Item.Detail.Metadata.Label
                    title="Capabilities"
                    text={[key.canSign ? "Sign" : null, key.canEncrypt ? "Encrypt" : null].filter(Boolean).join(" · ")}
                  />
                  <List.Item.Detail.Metadata.Label title="Created" text={key.created.toLocaleDateString()} />
                  {key.expires ? (
                    <List.Item.Detail.Metadata.Label title="Expires" text={key.expires.toLocaleDateString()} />
                  ) : null}
                  {key.hasSecret ? (
                    <List.Item.Detail.Metadata.Label title="Private Key" text="Available on this Mac" />
                  ) : null}
                </List.Item.Detail.Metadata>
              }
            />
          }
          actions={
            <ActionPanel>
              <ActionPanel.Section>
                <Action
                  title="Copy Public Key"
                  icon={Icon.Clipboard}
                  onAction={async () => {
                    const armored = await exportPublicKey(gpgConfig(), key.fingerprint);
                    await Clipboard.copy(armored);
                    showToast({ style: Toast.Style.Success, title: "Public key copied" });
                  }}
                />
                <Action.Push title="View Public Key" icon={Icon.Document} target={<PublicKeyDetail gpgKey={key} />} />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action.CopyToClipboard
                  title="Copy Fingerprint"
                  content={key.fingerprint}
                  icon={Icon.Fingerprint}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                />
                {key.email ? (
                  <Action.CopyToClipboard
                    title="Copy Email"
                    content={key.email}
                    icon={Icon.Person}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                  />
                ) : null}
                <Action.CopyToClipboard title="Copy Key ID" content={shortKeyId(key.fingerprint)} icon={Icon.Key} />
              </ActionPanel.Section>
              <ActionPanel.Section>
                <Action
                  title={showDetail ? "Hide Details" : "Show Details"}
                  icon={Icon.AppWindowSidebarRight}
                  onAction={() => setShowDetail((current) => !current)}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
                />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel.Section>
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
