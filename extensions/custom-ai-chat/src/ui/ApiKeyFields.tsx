import { Form, Icon } from "@raycast/api";
import { NO_KEY_VALUE, UNAVAILABLE_KEY_VALUE, maskApiKey, shortenAlias, type KeyOption } from "../lib/api-key-options";

interface ApiKeyFieldsProps {
  keyOptions: KeyOption[];
  useExistingKey: boolean;
  selectedAlias: string;
  apiKey: string;
  passwordPlaceholder?: string;
  onUseExistingKeyChange: (value: boolean) => void;
  onSelectedAliasChange: (value: string) => void;
  onApiKeyChange: (value: string) => void;
}

/** Shared checkbox + key-source selector (existing alias or new key) for add/edit forms. */
export function ApiKeyFields({
  keyOptions,
  useExistingKey,
  selectedAlias,
  apiKey,
  passwordPlaceholder = "Leave empty for no key",
  onUseExistingKeyChange,
  onSelectedAliasChange,
  onApiKeyChange,
}: ApiKeyFieldsProps) {
  return (
    <>
      <Form.Checkbox
        id="useExistingKey"
        label="Use an existing API key"
        value={useExistingKey}
        onChange={(value) => {
          onUseExistingKeyChange(value);
          onSelectedAliasChange(keyOptions[0]?.value ?? NO_KEY_VALUE);
        }}
        info="Pick a key already configured"
      />
      {useExistingKey ? (
        <Form.Dropdown
          id="existingKey"
          title="API Key"
          info="Leave empty if the provider needs no key"
          value={selectedAlias}
          onChange={onSelectedAliasChange}
          placeholder="Select an API key"
        >
          {selectedAlias === UNAVAILABLE_KEY_VALUE && (
            <Form.Dropdown.Item
              value={UNAVAILABLE_KEY_VALUE}
              title="Saved key unavailable — choose again"
              icon={Icon.Warning}
            />
          )}
          <Form.Dropdown.Item value={NO_KEY_VALUE} title="No API Key" icon={Icon.XMarkCircle} />
          {keyOptions.map((option) => (
            <Form.Dropdown.Item
              key={option.value}
              value={option.value}
              title={`${maskApiKey(option.key)} · ${shortenAlias(option.alias)}`}
              keywords={[option.alias]}
              icon={Icon.Key}
            />
          ))}
        </Form.Dropdown>
      ) : (
        <Form.PasswordField
          id="apiKey"
          title="API Key"
          value={apiKey}
          onChange={onApiKeyChange}
          placeholder={passwordPlaceholder}
          info="Leave empty if the provider needs no key"
        />
      )}
    </>
  );
}
