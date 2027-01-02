import {
  Action,
  ActionPanel,
  Color,
  Form,
  Icon,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useForm } from "@raycast/utils";
import { useState } from "react";
import { getOpenTodoClient } from "../api/instance";
import {
  interactionSummaryError,
  logInteraction,
  snoozePerson,
  type Interaction,
  type Person,
} from "../api/people";
import { addDaysYmd, addMonthsYmd, getLocalToday } from "../lib/dates";
import { safeText } from "../lib/e2ee";
import { commandShortcut } from "../lib/ui";
import { getPersonWebUrl } from "../lib/urls";

export const methods = {
  call: "Call",
  met: "Meeting",
  message: "Message",
  "": "Contact",
};
const contactMethods = Object.keys(methods) as Interaction["how"][];
export const methodIcons = {
  call: Icon.Phone,
  met: Icon.TwoPeople,
  message: Icon.SpeechBubble,
  "": Icon.CheckCircle,
};

type Props = {
  person: Person;
  scope: string;
  onChange: (
    request: Promise<unknown>,
    patch: Partial<Person>,
  ) => Promise<void>;
};

function LogInteractionForm({ person, scope, onChange }: Props) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);
  const { handleSubmit, itemProps } = useForm<{
    what: string;
    how: string;
    on: Date | null;
  }>({
    initialValues: { what: "", how: "call", on: new Date() },
    validation: {
      what: interactionSummaryError,
      how: FormValidation.Required,
      on: (date) =>
        date &&
        Number.isFinite(date.getTime()) &&
        getLocalToday(date) <= getLocalToday()
          ? undefined
          : "Choose today or an earlier date.",
    },
    async onSubmit({ what, how: method, on: date }) {
      const how = contactMethods.find((key) => (key || "day") === method);
      if (saving || !date || how === undefined) return false;
      const on = getLocalToday(date);
      setSaving(true);
      try {
        await onChange(
          logInteraction(getOpenTodoClient(scope), person.id, {
            on,
            how,
            what,
          }),
          on > (person.heard_on ?? "") ? { heard_on: on } : {},
        );
        pop();
        await showToast({
          style: Toast.Style.Success,
          title: "Interaction logged",
        });
      } catch (error) {
        await showFailureToast(error, { title: "Could not log interaction" });
        return false;
      } finally {
        setSaving(false);
      }
    },
  });
  return (
    <Form
      navigationTitle={`Log Interaction · ${safeText(person.name)}`}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Log Interaction"
            icon={Icon.CheckCircle}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.what}
        title="Summary"
        placeholder="What did you discuss? (optional)"
        autoFocus
      />
      <Form.Dropdown {...itemProps.how} title="Contact">
        {contactMethods.map((key) => (
          <Form.Dropdown.Item
            key={key}
            value={key || "day"}
            title={key ? methods[key] : "Date Only"}
            icon={methodIcons[key]}
          />
        ))}
      </Form.Dropdown>
      <Form.DatePicker
        {...itemProps.on}
        title="Date"
        type={Form.DatePicker.Type.Date}
      />
      <Form.Description text="This entry stays in your OpenTodo history. Nobody is notified." />
    </Form>
  );
}

export function PersonActions(props: Props & { refresh: () => void }) {
  const { person, scope, onChange, refresh } = props;
  const today = getLocalToday();
  const paused = person.quiet_until && person.quiet_until > today;
  async function logToday() {
    try {
      const on = getLocalToday();
      await onChange(
        logInteraction(getOpenTodoClient(scope), person.id, {
          on,
          how: "",
          what: "",
        }),
        { heard_on: on },
      );
      await showToast({
        style: Toast.Style.Success,
        title: "Contact logged for today",
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not log contact" });
    }
  }
  async function snooze(until: string | null) {
    try {
      await onChange(snoozePerson(getOpenTodoClient(scope), person.id, until), {
        quiet_until: until,
      });
      await showToast({
        style: Toast.Style.Success,
        title: until ? `Snoozed until ${until}` : "Catch-ups resumed",
      });
    } catch (error) {
      await showFailureToast(error, { title: "Could not update quiet period" });
    }
  }
  return (
    <>
      <Action.Push
        title="Log Interaction"
        icon={Icon.SpeechBubble}
        shortcut={commandShortcut("l")}
        target={<LogInteractionForm {...props} />}
      />
      {person.heard_on !== today && (
        <Action
          title="Log Contact Today"
          icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
          shortcut={commandShortcut("l", "shift")}
          onAction={logToday}
        />
      )}
      {paused ? (
        <Action
          title="Resume Catch-Ups"
          icon={Icon.Bell}
          onAction={() => snooze(null)}
        />
      ) : (
        <ActionPanel.Submenu
          title="Snooze"
          icon={Icon.Moon}
          shortcut={commandShortcut("s")}
        >
          <Action
            title="Until Tomorrow"
            icon={Icon.Sunrise}
            onAction={() => snooze(addDaysYmd(today, 1))}
          />
          <Action
            title="For a Week"
            icon={Icon.Calendar}
            onAction={() => snooze(addDaysYmd(today, 7))}
          />
          <Action
            title="For a Month"
            icon={Icon.Calendar}
            onAction={() => snooze(addMonthsYmd(today, 1))}
          />
        </ActionPanel.Submenu>
      )}
      <Action.OpenInBrowser
        title="Open Person in OpenTodo"
        url={getPersonWebUrl(getOpenTodoClient(scope).baseUrl, person.id)}
      />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
    </>
  );
}
