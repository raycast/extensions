import { Action, ActionPanel, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import ErrorView from "./components/ErrorView";
import { withSparkCLI } from "./components/SparkSetup";
import { CodeMatch } from "./lib/codes";
import { deliverCode, findCodes, preferredDelivery } from "./lib/deliverCode";
import { displayName, formatAddress } from "./lib/types";
import { openThreadInSpark } from "./lib/ui";

interface Context {
  /// Handed over by Find Verification Code; absent when launched directly.
  matches?: CodeMatch[];
}

function Command(props: LaunchProps<{ launchContext: Context }>) {
  const handedOver = props.launchContext?.matches;
  const { data, isLoading, error, revalidate } = usePromise(findCodes, [], {
    execute: !handedOver,
    onError: () => undefined,
  });
  // Refresh fetches again, replacing what was handed over.
  const matches = data ?? handedOver ?? [];
  const primary = preferredDelivery();

  if (error) {
    return (
      <List>
        <ErrorView error={error} onRetry={revalidate} />
      </List>
    );
  }

  const actions = (match: CodeMatch) => {
    const paste = (
      <Action
        key="paste"
        title="Paste to Frontmost App"
        icon={Icon.Clipboard}
        onAction={() => deliverCode(match.code, "paste")}
      />
    );
    const copy = (
      <Action
        key="copy"
        title="Copy to Clipboard"
        icon={Icon.CopyClipboard}
        onAction={() => deliverCode(match.code, "copy")}
      />
    );
    return (
      <ActionPanel>
        {primary === "paste" ? [paste, copy] : [copy, paste]}
        <Action
          title="Open in Spark"
          icon={Icon.Envelope}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => openThreadInSpark(String(match.email.id))}
        />
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </ActionPanel>
    );
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter codes...">
      <List.EmptyView
        icon={Icon.Key}
        title="No verification codes"
        description="No verification email with a 5 to 8 digit code arrived in the last 10 minutes."
        actions={
          <ActionPanel>
            <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
          </ActionPanel>
        }
      />
      {matches.map((match) => {
        const sender = match.email.from[0];
        return (
          <List.Item
            key={`${match.email.id}-${match.code}`}
            icon={Icon.Key}
            title={match.code}
            // A code from the body shows the text around it, to tell it from
            // a ZIP code or an order number; the subject is then the tooltip.
            subtitle={match.context ? { value: match.context, tooltip: match.email.subject } : match.email.subject}
            keywords={[match.email.subject ?? "", ...match.email.from.map((a) => a.email)]}
            accessories={[
              { text: sender ? displayName(sender) : undefined, tooltip: sender && formatAddress(sender) },
              { date: match.email.date ? new Date(match.email.date) : undefined },
            ]}
            actions={actions(match)}
          />
        );
      })}
    </List>
  );
}

export default withSparkCLI(Command);
