import { Action, ActionPanel, Icon, Keyboard, Toast, popToRoot, showToast } from "@raycast/api";
import { FLYN_ORIGIN, FlynLink } from "../lib/flyn-api";
import { signOut, usesBrowserSignIn } from "../lib/auth";
import { ClickBreakdownView } from "./ClickBreakdownView";
import { QrCodeView } from "./QrCodeView";

export function LinkActions({
  link,
  onReload,
  primary = "copy",
}: {
  link: FlynLink;
  onReload: () => void;
  primary?: "copy" | "analytics";
}) {
  const copy = <Action.CopyToClipboard key="copy" title="Copy Short Link" content={link.shortUrl} />;
  const analytics = (
    <Action.Push
      key="analytics"
      title="Show Click Analytics"
      icon={Icon.BarChart}
      target={<ClickBreakdownView link={link} />}
      shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
    />
  );
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primary === "analytics" ? [analytics, copy] : [copy, analytics]}
        <Action.OpenInBrowser title="Open Destination" url={link.url} shortcut={Keyboard.Shortcut.Common.Open} />
        <Action.Push
          title="Show QR Code"
          icon={Icon.Center}
          target={<QrCodeView link={link} />}
          shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser
          title="Open in Flyn Dashboard"
          url={`${FLYN_ORIGIN}/links/${link.id}`}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
        <Action.CopyToClipboard
          title="Copy Destination URL"
          content={link.url}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
        <Action
          title="Reload"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onReload}
        />
      </ActionPanel.Section>
      <SignOutSection />
    </ActionPanel>
  );
}

export function SignOutSection() {
  if (!usesBrowserSignIn()) return null;
  return (
    <ActionPanel.Section>
      <Action
        title="Sign out"
        icon={Icon.Logout}
        style={Action.Style.Destructive}
        onAction={async () => {
          await signOut();
          await popToRoot();
          await showToast({ style: Toast.Style.Success, title: "Signed out of Flyn" });
        }}
      />
    </ActionPanel.Section>
  );
}
