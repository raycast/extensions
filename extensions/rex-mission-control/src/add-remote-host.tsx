import { Action, ActionPanel, Form, Icon, open, popToRoot, showToast, Toast } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { copyError } from "./lib/setup";
import { addHost, checkHost, REX_BUNDLE_ID } from "./lib/rex";

type AddHostValues = {
  label: string;
  endpoints: string;
};

// A pairing link from another Mac's Rex, which Rex handles itself: it asks you to compare a code
const isPairingLink = (value: string) => /^rex:\/\/pair\?/i.test(value.trim());

function parseEndpoints(value: string): string[] {
  return value.split(/[\s,]+/).filter(Boolean);
}

export default function AddRemoteHost() {
  const submitting = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { handleSubmit, itemProps, setValidationError } = useForm<AddHostValues>({
    initialValues: { label: "", endpoints: "" },
    validation: {
      endpoints: (value) => (parseEndpoints(value ?? "").length > 0 ? undefined : "Enter an address or a pairing link"),
    },
    onSubmit: async ({ label, endpoints }) => {
      const pairing = isPairingLink(endpoints);
      // A pairing link names the host itself
      if (!label.trim() && !pairing) {
        setValidationError("label", "Enter a name for the host");
        return false;
      }
      if (submitting.current) {
        return false;
      }
      submitting.current = true;
      setIsSubmitting(true);
      if (pairing) {
        try {
          await open(endpoints.trim(), REX_BUNDLE_ID);
          await showToast({
            style: Toast.Style.Success,
            title: "Opened the Pairing Link in Rex",
            message: "Check that the six-digit code in Rex matches the one on the other Mac.",
          });
          await popToRoot();
        } catch (error) {
          await showFailureToast(error, { title: "Couldn't Open the Pairing Link", primaryAction: copyError(error) });
          submitting.current = false;
          setIsSubmitting(false);
        }
        return false;
      }
      const name = label.trim();
      const toast = await showToast({ style: Toast.Style.Animated, title: `Adding ${name}…` });

      try {
        await addHost(name, parseEndpoints(endpoints));
      } catch (addError) {
        await toast.hide();
        await showFailureToast(addError, { title: "Could Not Add Host", primaryAction: copyError(addError) });
        submitting.current = false;
        setIsSubmitting(false);
        return false;
      }

      toast.title = `Checking ${name}…`;
      const check = await checkHost(name).catch(() => undefined);
      if (check?.status === "reachable") {
        toast.style = Toast.Style.Success;
        toast.title = `Added ${name}`;
        toast.message = "Rex answered at this address.";
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = `Added ${name}, but it did not answer`;
        toast.message = check
          ? `${check.status}${check.detail ? `: ${check.detail}` : ""}`
          : "Rex could not check the host.";
        toast.primaryAction = copyError(toast.message);
      }
      await popToRoot();
    },
  });

  return (
    <Form
      navigationTitle="Add Remote Host"
      isLoading={isSubmitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Host" icon={Icon.Plus} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="e.g. Studio" autoFocus {...itemProps.label} />
      <Form.TextField
        title="Address"
        placeholder="e.g. studio.tailnet.ts.net or a rex://pair link"
        info="A hostname, Tailscale name or address:port, separated by commas when there are several; Rex tries each in turn. Or paste a rex://pair link from the other Mac's Rex, which Rex opens to pair with it."
        {...itemProps.endpoints}
      />
      <Form.Description text="Rex must be running on the host. The host is saved to your Rex home, so every device that follows it sees the host too. Pairing links need Use Superlogical Networking, in Rex's Developer settings." />
    </Form>
  );
}
