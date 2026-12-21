import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { gpgConfig } from "../lib/config";
import { armorBlock } from "../lib/gpg";
import { exportPublicKey, Key, keyName } from "../lib/keys";

type Props = {
  gpgKey: Key;
};

/** Loads the armored key only when the user asks for it. */
export function PublicKeyDetail({ gpgKey }: Props) {
  const { data, isLoading, error } = usePromise(
    (fingerprint: string) => exportPublicKey(gpgConfig(), fingerprint),
    [gpgKey.fingerprint],
  );

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={keyName(gpgKey)}
      markdown={data ? armorBlock(data.trim()) : error?.message ? `Could not export this key.\n\n${error.message}` : ""}
      actions={
        <ActionPanel>
          {data ? <Action.CopyToClipboard title="Copy Public Key" content={data} icon={Icon.Clipboard} /> : null}
          <Action.CopyToClipboard title="Copy Fingerprint" content={gpgKey.fingerprint} icon={Icon.Fingerprint} />
        </ActionPanel>
      }
    />
  );
}
