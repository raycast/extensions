import {
  Action,
  ActionPanel,
  Form,
  Icon,
  launchCommand,
  LaunchType,
  List,
  open,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { gpgConfig } from "./lib/config";
import { formatFingerprint, shortKeyId } from "./lib/gpg";
import { importKeyMaterial } from "./lib/keys";
import { findPublicKeys, FoundKey, keyserverUrl, LookupProblem } from "./lib/keyserver";

type Values = {
  query: string;
  community: boolean;
};

type Outcome = {
  keys: FoundKey[];
  problems: LookupProblem[];
  query: string;
  community: boolean;
};

export default function FindPublicKeys() {
  const [outcome, setOutcome] = useState<Outcome>();
  const [isSearching, setIsSearching] = useState(false);

  async function runLookup(query: string, community: boolean) {
    setIsSearching(true);
    try {
      const result = await findPublicKeys(gpgConfig(), query, { communityServer: community });
      setOutcome({ ...result, query, community });
      if (!result.keys.length) {
        showToast({
          style: Toast.Style.Failure,
          title: result.problems.length ? "Lookup failed" : "No key found",
          message: result.problems.length
            ? result.problems.map((problem) => `${problem.source}: ${problem.message}`).join("\n")
            : "Try the exact email address or the full fingerprint.",
        });
      }
    } catch (error) {
      showFailureToast(error, { title: "Lookup failed" });
    } finally {
      setIsSearching(false);
    }
  }

  async function handleSubmit(values: Values) {
    const query = values.query.trim();
    if (!query) {
      showToast({ style: Toast.Style.Failure, title: "Type an email or fingerprint" });
      return;
    }

    await runLookup(query, values.community);
  }

  if (!outcome) {
    return (
      <Form
        isLoading={isSearching}
        actions={
          <ActionPanel>
            <Action.SubmitForm title="Find Public Key" icon={Icon.MagnifyingGlass} onSubmit={handleSubmit} />
          </ActionPanel>
        }
      >
        <Form.TextField
          id="query"
          title="Email or Fingerprint"
          placeholder="name@domain.com"
          autoFocus
          info="Exact email or full fingerprint. Name-only search is not supported by privacy-respecting keyservers."
        />
        <Form.Checkbox
          id="community"
          label="Also ask keyserver.ubuntu.com"
          defaultValue={false}
          info="The only source that accepts a name, but it is frequently offline and its keys are unverified."
        />
        <Form.Description text="Looks in the key owner's domain (WKD), keys.openpgp.org and ProtonMail. The key is shown before anything is imported." />
      </Form>
    );
  }

  const retry = () => runLookup(outcome.query, outcome.community);
  const searchAgain = () => setOutcome(undefined);

  if (!outcome.keys.length) {
    return (
      <List isLoading={isSearching} searchBarPlaceholder="Filter results">
        <List.EmptyView
          icon={outcome.problems.length ? Icon.Warning : Icon.MagnifyingGlass}
          title={outcome.problems.length ? "Lookup Failed" : "No Public Key Found"}
          description={
            outcome.problems.length
              ? `Some sources could not be queried for ${outcome.query}.\n\n${outcome.problems
                  .map((problem) => `${problem.source}: ${problem.message}`)
                  .join("\n")}`
              : `Nothing for ${outcome.query}. WKD only works if the domain publishes keys, and keys.openpgp.org only returns keys whose owner confirmed their email.`
          }
          actions={
            <ActionPanel>
              {outcome.problems.length ? (
                <Action title="Retry Lookup" icon={Icon.ArrowClockwise} onAction={retry} />
              ) : null}
              <Action title="Search Again" icon={Icon.Pencil} onAction={searchAgain} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isSearching} searchBarPlaceholder="Filter results">
      <List.Section title={`Keys for ${outcome.query}`}>
        {outcome.keys.map((found) => (
          <List.Item
            key={found.key.fingerprint}
            title={found.key.name}
            subtitle={found.key.email ?? found.key.uid}
            icon={Icon.Key}
            keywords={[found.key.fingerprint, found.key.email ?? "", ...found.sources]}
            accessories={[
              { tag: { value: found.sources[0], color: found.sources[0] === "Web Key Directory" ? "green" : "blue" } },
              ...(found.sources.length > 1 ? [{ tag: `+${found.sources.length - 1}` }] : []),
              { text: shortKeyId(found.key.fingerprint) },
            ]}
            detail={
              <List.Item.Detail
                markdown={[
                  `## ${found.key.name}`,
                  found.key.email ? `**${found.key.email}**` : "",
                  "",
                  `Published at ${found.sources.join(", ")}.`,
                  "",
                  "Importing adds the public key only. Your trust in it stays unset until you certify it.",
                ]
                  .filter(Boolean)
                  .join("\n")}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.Label
                      title="Fingerprint"
                      text={formatFingerprint(found.key.fingerprint)}
                    />
                    <List.Item.Detail.Metadata.Label title="Key ID" text={shortKeyId(found.key.fingerprint)} />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.Label
                      title="Algorithm"
                      text={`${found.key.algorithm}${found.key.bits ? ` ${found.key.bits}` : ""}`}
                    />
                    <List.Item.Detail.Metadata.Label title="Created" text={found.key.created.toLocaleDateString()} />
                    <List.Item.Detail.Metadata.Label
                      title="Expires"
                      text={found.key.expires ? found.key.expires.toLocaleDateString() : "Never"}
                    />
                    <List.Item.Detail.Metadata.Separator />
                    <List.Item.Detail.Metadata.TagList title="Sources">
                      {found.sources.map((source) => (
                        <List.Item.Detail.Metadata.TagList.Item key={source} text={source} color="blue" />
                      ))}
                    </List.Item.Detail.Metadata.TagList>
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel>
                <ActionPanel.Section>
                  <Action
                    title="Import Public Key"
                    icon={Icon.Download}
                    onAction={async () => {
                      try {
                        await importKeyMaterial(gpgConfig(), found.material);
                        showToast({
                          style: Toast.Style.Success,
                          title: "Public key imported",
                          message: "Trust is still unset. Certify it if you verified the fingerprint.",
                        });
                      } catch (error) {
                        showFailureToast(error, { title: "Could not import the key" });
                      }
                    }}
                  />
                  <Action
                    title="Show My Keys"
                    icon={Icon.Key}
                    onAction={() => {
                      launchCommand({ name: "search-keys", type: LaunchType.UserInitiated }).catch((error) =>
                        showFailureToast(error, { title: "Could not open Search Keys" }),
                      );
                    }}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action.CopyToClipboard
                    title="Copy Fingerprint"
                    content={found.key.fingerprint}
                    icon={Icon.Fingerprint}
                  />
                  {found.sources
                    .map((source) => ({ source, url: keyserverUrl(source, found.key.fingerprint) }))
                    .filter((entry) => entry.url)
                    .slice(0, 1)
                    .map((entry) => (
                      <Action
                        key={entry.source}
                        title={`Open on ${entry.source}`}
                        icon={Icon.Globe}
                        onAction={() => entry.url && open(entry.url)}
                      />
                    ))}
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Search Again"
                    icon={Icon.ArrowClockwise}
                    onAction={searchAgain}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      {outcome.problems.length ? (
        <List.Section title="Unavailable Sources">
          {outcome.problems.map((problem) => (
            <List.Item
              key={problem.source}
              title={problem.source}
              subtitle={problem.message}
              icon={Icon.Warning}
              accessories={[{ text: "Skipped" }]}
              actions={
                <ActionPanel>
                  <Action title="Retry Lookup" icon={Icon.ArrowClockwise} onAction={retry} />
                  <Action.CopyToClipboard title="Copy Error" content={`${problem.source}: ${problem.message}`} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
