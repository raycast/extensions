import { Color, Form, Icon } from "@raycast/api";
import { Key, keyName, trustLabel } from "../lib/keys";

type Props = {
  keys: Key[];
  defaultValue?: string[];
};

/**
 * Only usable encryption keys are offered. Trust is not hidden: untrusted keys
 * are tinted and labelled, because encrypting to the wrong key is silent.
 */
export function RecipientPicker({ keys, defaultValue }: Props) {
  const available = keys.filter((key) => key.canEncrypt && !key.isExpired && !key.isRevoked);

  return (
    <Form.TagPicker
      id="recipients"
      title="Recipients"
      placeholder="Choose at least one recipient"
      defaultValue={defaultValue}
      info="Untrusted keys will ask for confirmation before encrypting."
    >
      {available.map((key) => (
        <Form.TagPicker.Item
          key={key.fingerprint}
          value={key.fingerprint}
          title={
            key.trust === "ultimate" || key.trust === "full"
              ? keyName(key)
              : `${keyName(key)} (${trustLabel(key.trust).toLowerCase()})`
          }
          icon={{
            source: Icon.Key,
            tintColor: key.trust === "ultimate" || key.trust === "full" ? Color.Green : Color.Orange,
          }}
        />
      ))}
    </Form.TagPicker>
  );
}
