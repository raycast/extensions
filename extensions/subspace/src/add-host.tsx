import { Action, ActionPanel, Form, Icon, showHUD } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { parseAddress } from "./lib/address";
import { addHost, DEFAULT_PORTS, reportError } from "./lib/subspace";
import { RemoteProtocol } from "./lib/types";

type Values = { address: string; protocol: string; port: string; name: string; group: string };

function validPort(text: string): boolean {
  const port = Number(text);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export default function AddHost() {
  const { handleSubmit, itemProps, values } = useForm<Values>({
    initialValues: { protocol: "vnc" },
    validation: {
      address: (value) => {
        if (!value || value.trim() === "") return "Enter an address";
        if (!parseAddress(value)) return "Use host, host:port, vnc://host or rdp://host";
      },
      protocol: FormValidation.Required,
      port: (value) => {
        if (value && value.trim() !== "" && !validPort(value.trim())) return "Port must be 1 to 65535";
      },
    },
    async onSubmit(form) {
      const parsed = parseAddress(form.address);
      if (!parsed) return;
      const port = form.port.trim() !== "" ? Number(form.port.trim()) : parsed.port;
      try {
        // Subspace opens its editor prefilled; the user saves the host there. The form stays open on failure.
        await addHost({
          address: parsed.host,
          port,
          protocol: parsed.protocol ?? (form.protocol as RemoteProtocol),
          name: form.name,
          group: form.group,
        });
        await showHUD("Finish the host in Subspace");
      } catch (error) {
        await reportError("Could not open Subspace", error);
      }
    },
  });

  const protocol = (values.protocol as RemoteProtocol) || "vnc";

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open in Subspace" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Address" placeholder="mac.local, 192.168.1.20 or rdp://server" {...itemProps.address} />
      <Form.Dropdown title="Protocol" {...itemProps.protocol}>
        <Form.Dropdown.Item value="vnc" title="VNC (Screen Sharing)" />
        <Form.Dropdown.Item value="rdp" title="RDP" />
      </Form.Dropdown>
      <Form.TextField title="Port" placeholder={String(DEFAULT_PORTS[protocol])} {...itemProps.port} />
      <Form.TextField title="Name" placeholder="Optional" {...itemProps.name} />
      <Form.TextField title="Group" placeholder="Optional" {...itemProps.group} />
      <Form.Description text="Subspace opens its host editor with these details. Save the host there." />
    </Form>
  );
}
