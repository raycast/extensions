import { Action, ActionPanel, Detail, Form, Icon, LaunchProps } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { connectTo } from "./connect";
import { DEFAULT_PORTS, Protocol, Target, isValidHost, isValidPort, parseTarget } from "./target";

export default function Command({ arguments: args }: LaunchProps<{ arguments: Arguments.QuickConnect }>) {
  const protocol = (args.protocol || "rdp") as Protocol;
  const target = parseTarget(args.host ?? "");

  // A scheme typed into the host wins over the dropdown.
  if (target) return <Connecting target={{ ...target, protocol: target.protocol ?? protocol }} />;
  return <ConnectForm target={{ host: args.host ?? "", protocol }} />;
}

function Connecting({ target }: { target: Target }) {
  // Effects can run twice in development, which would open two sessions.
  const started = useRef(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    connectTo(target).then((opened) => setFailed(!opened));
  }, []);

  // A toast explains the failure. The form allows a retry.
  if (failed) return <ConnectForm target={target} />;
  return <Detail markdown={`Opening **${target.host}** in Jump Desktop…`} />;
}

interface FormValues {
  host: string;
  protocol: string;
  port: string;
  username: string;
}

function ConnectForm({ target }: { target: Target }) {
  const { handleSubmit, itemProps, values } = useForm<FormValues>({
    initialValues: {
      host: target.host,
      protocol: target.protocol ?? "rdp",
      port: target.port ?? "",
      username: target.username ?? "",
    },
    validation: {
      host: (value) => (isValidHost(value?.trim() ?? "") ? undefined : "Enter a host name or IP address"),
      port: (value) => (!value?.trim() || isValidPort(value.trim()) ? undefined : "Enter a port from 1 to 65535"),
    },
    onSubmit: async (submitted) => {
      await connectTo({
        host: submitted.host.trim(),
        port: submitted.port.trim(),
        username: submitted.username.trim(),
        protocol: submitted.protocol as Protocol,
      });
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect" icon={Icon.Monitor} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Host" placeholder="Host name or IP address" {...itemProps.host} />
      <Form.Dropdown title="Protocol" {...itemProps.protocol}>
        <Form.Dropdown.Item value="rdp" title="RDP" />
        <Form.Dropdown.Item value="vnc" title="VNC" />
      </Form.Dropdown>
      <Form.TextField
        title="Port"
        placeholder={String(DEFAULT_PORTS[values.protocol as Protocol] ?? "")}
        {...itemProps.port}
      />
      <Form.TextField title="Username" placeholder="Optional" {...itemProps.username} />
    </Form>
  );
}
