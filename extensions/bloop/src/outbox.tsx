import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCachedPromise, useForm } from "@raycast/utils";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";
import { asText, inline, longWhen, parseAddress, shortWhen } from "./lib/format";
import type { OutboxEmail } from "./lib/types";

const states: Record<OutboxEmail["state"], { text: string; color: Color; icon: Icon }> = {
  scheduled: { text: "Scheduled", color: Color.Blue, icon: Icon.Clock },
  undo_send: { text: "Sending soon", color: Color.Orange, icon: Icon.Hourglass },
  sending: { text: "Sending", color: Color.Green, icon: Icon.Airplane },
  failed: { text: "Failed", color: Color.Red, icon: Icon.ExclamationMark },
};

/** Whether an email has a real send time: Bloop gives one that didn't send a time far in the future. */
const hasTime = (email: OutboxEmail) => new Date(email.send_at).getFullYear() < 3000;

/** Email waiting to go: scheduled for later, in its Undo Send seconds, or failed. */
export default function Outbox() {
  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(bloop.listOutbox, [], {
    keepPreviousData: true,
    onError: toastUnlessSetup("Couldn't load the Outbox", () => revalidate()),
  });

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load the Outbox" />;
  }

  const emails = data ?? [];

  /** Runs a change with a toast; whether it worked. */
  async function act(title: string, work: () => Promise<string>, done: string, removes = false, id?: string) {
    const toast = await showToast({ style: Toast.Style.Animated, title });
    try {
      const said = await mutate(work(), {
        optimisticUpdate: removes && id ? (emails) => (emails ?? []).filter((one) => one.outbox_id !== id) : undefined,
      });
      toast.style = Toast.Style.Success;
      toast.title = done;
      toast.message = said;
      return true;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Couldn't do that";
      toast.message = error instanceof Error ? error.message : String(error);
      return false;
    }
  }

  return (
    <List isLoading={isLoading} isShowingDetail={emails.length > 0} searchBarPlaceholder="Filter waiting emails…">
      <List.EmptyView
        icon={Icon.Airplane}
        title="Nothing waiting to go"
        description="Emails you schedule show up here until they're sent. Choose “Send later” when you write one."
      />
      {emails.map((email) => {
        const state = states[email.state];
        const to = email.to.map((address) => parseAddress(address).name).join(", ");
        return (
          <List.Item
            key={email.outbox_id}
            icon={{ source: state.icon, tintColor: state.color }}
            title={email.subject || "(No Subject)"}
            keywords={[...email.to, email.from]}
            accessories={[
              hasTime(email)
                ? { text: shortWhen(email.send_at), tooltip: longWhen(email.send_at) }
                : { text: "Didn't send", tooltip: email.failure },
            ]}
            detail={
              <List.Item.Detail
                markdown={`## ${inline(email.subject || "(No Subject)")}\n\n${email.failure ? `**Couldn't send:** ${inline(email.failure)}\n\n` : ""}${asText(email.preview)}`}
                metadata={
                  <List.Item.Detail.Metadata>
                    <List.Item.Detail.Metadata.TagList title="Status">
                      <List.Item.Detail.Metadata.TagList.Item text={state.text} color={state.color} />
                    </List.Item.Detail.Metadata.TagList>
                    <List.Item.Detail.Metadata.Label
                      title="Sends"
                      text={hasTime(email) ? longWhen(email.send_at) : "When you try again"}
                    />
                    <List.Item.Detail.Metadata.Label title="From" text={email.from} />
                    <List.Item.Detail.Metadata.Label title="To" text={to || "—"} />
                    {email.cc.length > 0 && <List.Item.Detail.Metadata.Label title="Cc" text={email.cc.join(", ")} />}
                    {email.bcc.length > 0 && (
                      <List.Item.Detail.Metadata.Label title="Bcc" text={email.bcc.join(", ")} />
                    )}
                    {email.attachments.length > 0 && (
                      <List.Item.Detail.Metadata.Label title="Attachments" text={email.attachments.join("\n")} />
                    )}
                  </List.Item.Detail.Metadata>
                }
              />
            }
            actions={
              <ActionPanel title={email.subject || "(No Subject)"}>
                {email.state !== "sending" && (
                  <Action
                    title={email.state === "failed" ? "Try Again" : "Send Now"}
                    icon={Icon.Airplane}
                    onAction={() =>
                      act("Sending…", () => bloop.sendNow(email.outbox_id), "Sending now", true, email.outbox_id)
                    }
                  />
                )}
                {email.state === "scheduled" && (
                  <Action.Push
                    title="Change Send Time…"
                    icon={Icon.Calendar}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={
                      <RescheduleForm
                        email={email}
                        onPick={(when) =>
                          act("Rescheduling…", () => bloop.reschedule(email.outbox_id, when), "Rescheduled")
                        }
                      />
                    }
                  />
                )}
                {email.state !== "sending" && (
                  <Action
                    title="Don't Send"
                    icon={Icon.XMarkCircle}
                    style={Action.Style.Destructive}
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    onAction={async () => {
                      const sure = await confirmAlert({
                        title: "Don't send this email?",
                        message: `“${email.subject || "(No Subject)"}” to ${to || "nobody"} won't be sent.`,
                        primaryAction: { title: "Don't Send", style: Alert.ActionStyle.Destructive },
                      });
                      if (sure) {
                        await act(
                          "Cancelling…",
                          () => bloop.cancelSend(email.outbox_id),
                          "Cancelled",
                          true,
                          email.outbox_id,
                        );
                      }
                    }}
                  />
                )}
                <Action
                  title="Reload"
                  icon={Icon.ArrowClockwise}
                  shortcut={Keyboard.Shortcut.Common.Refresh}
                  onAction={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function RescheduleForm({ email, onPick }: { email: OutboxEmail; onPick: (when: Date) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ when: Date | null }>({
    initialValues: { when: hasTime(email) ? new Date(email.send_at) : null },
    validation: {
      when: (value) => (!value || value.getTime() <= Date.now() ? "Pick a time in the future" : undefined),
    },
    // Stays open, with the time picked, if Bloop doesn't take the change.
    onSubmit: async ({ when }) => {
      if (when && (await onPick(when))) pop();
    },
  });
  return (
    <Form
      navigationTitle="Change Send Time"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Reschedule" icon={Icon.Clock} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Email" text={email.subject || "(No Subject)"} />
      <Form.DatePicker title="Send At" {...itemProps.when} />
    </Form>
  );
}
