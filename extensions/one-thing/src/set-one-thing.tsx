import {
  Form,
  Cache,
  ActionPanel,
  Action,
  Icon,
  LaunchProps,
  Keyboard,
  Alert,
  confirmAlert,
  getPreferenceValues,
  showToast,
  Toast,
} from "@raycast/api";
import { deleteHistory } from "./check-in-storage";
import { removeTheThing, setTheThing, updateMenubar } from "./utils";

const cache = new Cache();

const placeholders = [
  "Eat more healthily",
  "Exercise",
  "Reply to Sarah’s email",
  "Be happy",
  "Stop procrastinating",
  "Finish the 🦄 project",
  "Important meeting today",
];

const placeholder = placeholders[Math.floor(Math.random() * placeholders.length)];

export default function Command(
  props: LaunchProps<{ arguments?: Arguments.SetOneThing; launchContext: { oneThing: string } }>
) {
  const oneThingFromLaunchProps = props.arguments?.oneThing ?? props.launchContext?.oneThing;
  if (oneThingFromLaunchProps) {
    return setTheThing(oneThingFromLaunchProps);
  }

  const oneThing = cache.get("onething");

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm icon={Icon.Pencil} title="Set the Thing" onSubmit={(values) => setTheThing(values.text)} />
          {oneThing ? (
            <Action
              style={Action.Style.Destructive}
              icon={Icon.Trash}
              title="Remove the Thing"
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={removeTheThing}
            />
          ) : null}
          {getPreferenceValues<Preferences.SetOneThing>().dailyCheckIn ? (
            <Action
              style={Action.Style.Destructive}
              icon={Icon.XMarkCircle}
              title="Delete Check-in History"
              onAction={deleteCheckInHistory}
            />
          ) : null}
        </ActionPanel>
      }
    >
      <Form.TextField id="text" placeholder={placeholder} title="One Thing" />
    </Form>
  );
}

async function deleteCheckInHistory() {
  const ok = await confirmAlert({
    title: "Delete the check-in history?",
    message: "Your answers and the days you showed up are stored only on this Mac. This cannot be undone.",
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!ok) return;
  await deleteHistory();
  await updateMenubar({ shouldPopAndClose: false });
  await showToast({ title: "Deleted Check-In History", style: Toast.Style.Success });
}
