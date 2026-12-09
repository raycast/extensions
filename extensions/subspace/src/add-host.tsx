import { Action, ActionPanel, Form, Icon, showHUD } from "@raycast/api";
import { useState } from "react";
import { parseAddress } from "./lib/address";
import { addHost, DEFAULT_PORTS, reportError } from "./lib/subspace";
import { RemoteProtocol } from "./lib/types";

type Values = { address: string; protocol: string; port: string; name: string; group: string };

export default function AddHost() {
  const [addressError, setAddressError] = useState<string | undefined>();
  const [portError, setPortError] = useState<string | undefined>();
  const [protocol, setProtocol] = useState<RemoteProtocol>("vnc");

  async function submit(values: Values) {
    const parsed = parseAddress(values.address);
    if (!parsed) {
      setAddressError("Use host, host:port, vnc://host or rdp://host");
      return;
    }
    let port = parsed.port;
    if (values.port.trim() !== "") {
      port = Number(values.port.trim());
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        setPortError("Port must be 1 to 65535");
        return;
      }
    }
    try {
      // Subspace opens its editor prefilled; the user saves the host there. The form stays open on failure.
      await addHost({
        address: parsed.host,
        port,
        protocol: parsed.protocol ?? protocol,
        name: values.name,
        group: values.group,
      });
      await showHUD("Finish the host in Subspace");
    } catch (error) {
      await reportError("Could not open Subspace", error);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open in Subspace" icon={Icon.Plus} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="address"
        title="Address"
        placeholder="mac.local, 192.168.1.20 or rdp://server"
        error={addressError}
        onChange={() => setAddressError(undefined)}
      />
      <Form.Dropdown
        id="protocol"
        title="Protocol"
        value={protocol}
        onChange={(value) => setProtocol(value as RemoteProtocol)}
      >
        <Form.Dropdown.Item value="vnc" title="VNC (Screen Sharing)" />
        <Form.Dropdown.Item value="rdp" title="RDP" />
      </Form.Dropdown>
      <Form.TextField
        id="port"
        title="Port"
        placeholder={String(DEFAULT_PORTS[protocol])}
        error={portError}
        onChange={() => setPortError(undefined)}
      />
      <Form.TextField id="name" title="Name" placeholder="Optional" />
      <Form.TextField id="group" title="Group" placeholder="Optional" />
      <Form.Description text="Subspace opens its host editor with these details. Save the host there." />
    </Form>
  );
}
