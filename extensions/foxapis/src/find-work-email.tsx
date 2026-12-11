import { Action, ActionPanel, Detail, Icon, LaunchProps, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { EmailResult, foxapis } from "./lib";

export default function Command(props: LaunchProps<{ arguments: Arguments.FindWorkEmail }>) {
  const { website, name } = props.arguments;
  const { data, isLoading, error, revalidate } = usePromise(
    (w: string, n: string) =>
      foxapis<EmailResult>("/v1/find_email", { body: { website: w, ...(n ? { name: n } : {}) } }),
    [website, name ?? ""],
  );

  const markdown = error
    ? `# Could not search\n\n${error.message}`
    : isLoading
      ? "Searching…"
      : data?.email
        ? `# ${data.email}\n\nCheck result: **${data.verification?.status ?? data.email_status ?? "not stated"}**\n\nA call that finds no email is not charged.`
        : `# No email found\n\nNothing was found for ${name ? `${name} at ` : ""}${website}, and nothing was charged.`;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {error && <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />}
          {error && <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />}
          {data?.email && <Action.CopyToClipboard title="Copy Email" content={data.email} />}
          <Action.OpenInBrowser title="See Prices" url="https://foxapis.com/pricing?ref=raycast" />
        </ActionPanel>
      }
    />
  );
}
