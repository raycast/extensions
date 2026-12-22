import { Action, ActionPanel, Color, Detail, Icon, getPreferenceValues, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef } from "react";
import type { Channel } from "./catalog";
import { BirdError } from "./client";
import { authorizeBird, SignInRequiredError } from "./oauth";
import { literal } from "./review";
import { display, label } from "./forms";

export const channelIcons = {
  email: "channel-email.svg",
  sms: "channel-sms.svg",
  whatsapp: "channel-whatsapp.svg",
  amb: "channel-amb.svg",
} satisfies Record<Channel, string>;

export function statusColor(value: unknown): Color {
  const status = display(value);
  if (["delivered", "read", "active", "verified", "open"].includes(status)) return Color.Green;
  if (["failed", "bounced", "rejected", "undelivered", "expired"].includes(status)) return Color.Red;
  if (["warning", "temporary_failure", "pending", "draft"].includes(status)) return Color.Orange;
  if (["sent", "accepted", "queued", "processing"].includes(status)) return Color.Blue;
  return Color.SecondaryText;
}

export function StatusMetadata({ value, title = "Status" }: { value: unknown; title?: string }) {
  return (
    <Detail.Metadata.TagList title={title}>
      <Detail.Metadata.TagList.Item text={value ? label(display(value)) : "Unavailable"} color={statusColor(value)} />
    </Detail.Metadata.TagList>
  );
}

export function APIResponse({ value }: { value: unknown }) {
  return (
    <Detail
      navigationTitle="API Response"
      markdown={literal(value)}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy API Response" content={JSON.stringify(value, null, 2)} />
        </ActionPanel>
      }
    />
  );
}

export function needsCredentialRecovery(error: unknown): boolean {
  return error instanceof SignInRequiredError || (error instanceof BirdError && error.credentialRecoveryRecommended);
}

export function ConnectionAction({ onConnected }: { onConnected: () => void }) {
  const busy = useRef(false);
  const key = Boolean(getPreferenceValues<Preferences>().api_key?.trim());
  return (
    <Action
      title={key ? "Update Access Key" : "Reconnect Bird"}
      icon={Icon.Person}
      onAction={async () => {
        if (busy.current) return;
        if (key) return openExtensionPreferences();
        busy.current = true;
        try {
          await authorizeBird(undefined, true);
          onConnected();
        } catch (error) {
          await showFailureToast(error, {
            title: "Could Not Reconnect",
          });
        } finally {
          busy.current = false;
        }
      }}
    />
  );
}
