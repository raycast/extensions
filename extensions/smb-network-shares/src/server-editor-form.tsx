import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { useState } from "react";

export type EditableServer = {
  id: string;
  label: string;
  host: string;
  altHosts: string[];
};

export type ServerEditValues = {
  label: string;
  host: string;
  altHosts: string[];
};

export function ServerEditorForm({
  server,
  initialAlternateAddress,
  onSave,
}: {
  server: EditableServer;
  initialAlternateAddress?: string;
  onSave: (values: ServerEditValues) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [label, setLabel] = useState(server.label);
  const [host, setHost] = useState(server.host);
  const [alternate, setAlternate] = useState(server.altHosts.join(", ") || initialAlternateAddress || "");

  return (
    <Form
      navigationTitle={`Edit Server · ${server.label}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Server"
            icon={Icon.Check}
            onSubmit={async () => {
              const nextHost = host.trim();
              if (!nextHost) {
                await showToast({ style: Toast.Style.Failure, title: "Primary address is required" });
                return;
              }
              await onSave({
                label: label.trim() || nextHost,
                host: nextHost,
                altHosts: alternate
                  .split(",")
                  .map((address) => address.trim())
                  .filter(Boolean),
              });
              pop();
            }}
          />
          <Action title="Cancel" icon={Icon.XMarkCircle} onAction={pop} />
        </ActionPanel>
      }
    >
      <Form.Description text="The display name appears in Raycast. Mounting tries the primary address first, then alternate addresses." />
      <Form.TextField id="label" title="Display name" value={label} onChange={setLabel} placeholder="Media server" />
      <Form.TextField
        id="host"
        title="Primary address"
        value={host}
        onChange={setHost}
        placeholder="server.local or server.tailnet.example"
      />
      <Form.TextField
        id="alternate"
        title="Alternate address"
        value={alternate}
        onChange={setAlternate}
        placeholder="Tailscale hostname or IP"
      />
    </Form>
  );
}
