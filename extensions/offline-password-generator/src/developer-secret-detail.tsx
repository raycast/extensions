import { Icon, List } from "@raycast/api";
import { type PresentedSecret } from "./lib/developer-session";
import { renderPasswordMarkdown } from "./lib/preview";

const EMPTY = "Set a valid configuration to generate a secret.";

export function DeveloperSecretDetail(props: { secret: PresentedSecret | null; visible: boolean }) {
  const secret = props.secret;
  const shown = secret === null ? null : props.visible ? secret.formatted : "•".repeat(secret.formattedLength);
  return (
    <List.Item.Detail
      markdown={shown === null ? EMPTY : renderPasswordMarkdown(shown)}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title={secret === null ? "Entropy" : entropyTitle(secret)} />
          <List.Item.Detail.Metadata.Label
            title={secret === null ? "Random bytes" : `Random bytes: ${secret.byteLength}`}
          />
          <List.Item.Detail.Metadata.Label
            title={secret === null ? "Encoded length" : `Encoded length: ${secret.encodedLength}`}
          />
          <List.Item.Detail.Metadata.Label
            title={secret === null ? "Formatted length" : `Formatted length: ${secret.formattedLength}`}
          />
          {secret?.timestampMs !== null && secret?.timestampMs !== undefined ? (
            <List.Item.Detail.Metadata.Label title={`Timestamp: ${new Date(secret.timestampMs).toISOString()}`} />
          ) : null}
          {secret === null ? null : <List.Item.Detail.Metadata.Label title={secret.note} />}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label title="Generation" text="On this Mac" icon={Icon.Lock} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function entropyTitle(secret: PresentedSecret): string {
  if (secret.kind === "uuid") {
    return `Random bits: ${secret.entropyBits}`;
  }
  return `Entropy: ${secret.entropyBits} bits`;
}
