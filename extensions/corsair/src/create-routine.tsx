import {
  Action,
  ActionPanel,
  Form,
  Icon,
  LaunchProps,
  LaunchType,
  Toast,
  launchCommand,
  showToast,
  useNavigation,
} from "@raycast/api";
import { useForm, withAccessToken } from "@raycast/utils";

import { createRoutine } from "./lib/corsair";
import { showError } from "./lib/format";
import { corsairAuth } from "./lib/oauth";

type Values = { intent: string };

const EXAMPLES = [
  "Every weekday at 9am, send me a Slack DM with the GitHub PRs waiting on my review.",
  "When an email from a customer mentions 'refund', add an item for me with the email linked.",
  "Every Friday at 5pm, post this week's merged PRs in #eng.",
];

export function CreateRoutineForm({ onCreated, draft }: { onCreated?: () => void; draft?: Values }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, reset } = useForm<Values>({
    initialValues: draft,
    validation: {
      intent: (v) => {
        if (!v?.trim()) return "Describe when it runs and what it does";
        if (v.trim().length < 12) return "Say a little more: when it runs, and what it does";
      },
    },
    async onSubmit({ intent }) {
      const toast = await showToast({ style: Toast.Style.Animated, title: "Sending to Corsair" });
      try {
        const reply = await createRoutine(intent);
        toast.style = Toast.Style.Success;
        toast.title = reply.question ? "Corsair has a question" : "Corsair is building your routine";
        toast.message =
          (typeof reply.question === "string" && reply.question) ||
          (typeof reply.message === "string" && reply.message) ||
          "It shows under Being Built in Search Routines until it's ready.";
        toast.primaryAction = {
          title: "Open Routines",
          onAction: () => launchCommand({ name: "routines", type: LaunchType.UserInitiated }),
        };
        reset({ intent: "" });
        if (onCreated) {
          onCreated();
          pop();
        }
      } catch (err) {
        toast.hide();
        await showError(err, "Couldn't create the routine");
      }
    },
  });

  return (
    <Form
      navigationTitle="Create Routine"
      enableDrafts={!onCreated}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Routine" icon={Icon.Wand} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        title="Routine"
        placeholder="When something happens, or on a schedule, what should Corsair do?"
        info="Say when it runs and what it does, in your own words. Corsair writes the routine, tests it on recent events and asks if anything is unclear."
        {...itemProps.intent}
      />
      {EXAMPLES.map((example, i) => (
        <Form.Description key={example} title={i === 0 ? "For example" : ""} text={example} />
      ))}
    </Form>
  );
}

function CreateRoutine(props: LaunchProps<{ draftValues: Values }>) {
  return <CreateRoutineForm draft={props.draftValues} />;
}

export default withAccessToken(corsairAuth)(CreateRoutine);
