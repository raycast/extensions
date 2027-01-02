import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import {
  BillingLinks,
  PRO_TRIAL_URL,
  STARTER_PACK_URL,
} from "../lib/suprsonic";

interface CreditsExhaustedViewProps {
  message: string;
  links?: BillingLinks;
  onRetry: () => void;
}

export function CreditsExhaustedView({
  message,
  links,
  onRetry,
}: CreditsExhaustedViewProps) {
  const planUrl = links?.planUrl || PRO_TRIAL_URL;
  const packUrl = links?.packUrl || STARTER_PACK_URL;
  const markdown = [
    "# Out of Suprsonic Credits",
    "",
    message,
    "",
    "Choose an instant top-up option (failed calls cost 0 credits):",
    "",
    "- **Free 7-Day Pro Trial**: 300 credits free for 7 days ($0 today, then $29/mo for 2,000 credits).",
    "- **$9 Starter Pack**: 500 credits, one-time payment, valid for 12 months, no subscription.",
  ].join("\n");

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Start Free 7-Day Pro Trial ($0 Today)"
            icon={Icon.Stars}
            url={planUrl}
          />
          <Action.OpenInBrowser
            title="Buy 500 Credits ($9 Once)"
            icon={Icon.CreditCard}
            url={packUrl}
          />
          <Action
            title="Retry Request"
            icon={Icon.ArrowClockwise}
            onAction={onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
