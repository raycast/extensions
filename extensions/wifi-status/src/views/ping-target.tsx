import { Action, ActionPanel, Form, getPreferenceValues, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { useEffect } from "react";
import { loadTargetOverride, saveTargetOverride } from "../lib/raycast/storage";
import { chooseTarget, validTarget } from "../lib/settings";

/**
 * Change Ping Target, from the Internet pane: the address the internet ping goes to. Saved for Wi-Fi Status
 * (it overrides the preference); Reset to Default goes back to the preference.
 */
export default function PingTargetForm({ onSaved }: { onSaved?: () => void }) {
  const { pop } = useNavigation();
  const preference = chooseTarget(null, getPreferenceValues<Preferences>().internetTarget);
  const done = async (target: string | null) => {
    try {
      await saveTargetOverride(target);
      await showToast({ style: Toast.Style.Success, title: `Pinging ${target ?? preference}` });
      onSaved?.();
      pop();
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't save the ping target" });
    }
  };
  const { handleSubmit, itemProps, setValue } = useForm<{ target: string }>({
    // The target in use: the one saved here, else the preference.
    initialValues: { target: preference },
    onSubmit: (values) => {
      const target = validTarget(values.target);
      if (target) void done(target);
    },
    validation: {
      target: (value) =>
        validTarget(value ?? "") ? undefined : "Enter an IP address or host name, like 1.1.1.1 or one.one.one.one",
    },
  });
  useEffect(() => {
    void loadTargetOverride()
      .then((o) => setValue("target", chooseTarget(o, preference)))
      .catch(() => undefined);
  }, []);
  return (
    <Form
      navigationTitle="Change Ping Target"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Ping Target" icon={Icon.Check} onSubmit={handleSubmit} />
          <Action title="Reset to Default" icon={Icon.ArrowCounterClockwise} onAction={() => void done(null)} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.target}
        title="Ping Target"
        placeholder="1.1.1.1"
        info="The address pinged to measure the internet: an IP address or host name. A second target (8.8.8.8, or 1.1.1.1) is always pinged too, so one blocked target never decides alone."
      />
      <Form.Description text={`Default from the extension's preferences: ${preference}.`} />
    </Form>
  );
}
