import {
  Action,
  ActionPanel,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { runAppleScript, useForm, usePromise } from "@raycast/utils";
import { randomUUID } from "node:crypto";
import { useState } from "react";
import { z } from "zod";
import { call } from "./api";
import { attempt, ErrorView } from "./shared";
import { day, talk } from "./model";

const event = z.object({ title: z.string(), date: z.string(), location: z.string().nullish() });
type Event = z.infer<typeof event>;
async function calendar() {
  const json = await runAppleScript(
    `const start = new Date(), end = new Date(Date.now()+30*86400000);
JSON.stringify(Application('Calendar').calendars().flatMap(c=>c.events.whose({_and:[{startDate:{_greaterThan:start}},{startDate:{_lessThan:end}}]})().map(e=>({title:e.summary(),date:e.startDate().toISOString(),location:e.location()}))))`,
    { language: "JavaScript", timeout: 30000 },
  );
  return event
    .array()
    .parse(JSON.parse(json))
    .sort((a, b) => a.date.localeCompare(b.date));
}
function Calendar({ choose }: { choose: (item: Event) => void }) {
  const { data, error, isLoading, revalidate } = usePromise(calendar);
  const { pop } = useNavigation();
  if (error) return <ErrorView error={error} retry={revalidate} />;
  return (
    <List
      searchBarPlaceholder="Search upcoming calendar events"
      navigationTitle="Next 30 Days"
      isLoading={isLoading}
    >
      {data?.map((e, i) => (
        <List.Item
          key={i}
          title={e.title}
          subtitle={new Date(e.date).toLocaleString()}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Calendar}
                title="Use Event"
                onAction={() => {
                  choose(e);
                  pop();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
type TalkFields = { title: string; date: Date | null; location: string };
export default function CreateTalk() {
  const [busy, setBusy] = useState(false);
  const { handleSubmit, itemProps, reset } = useForm<TalkFields>({
    initialValues: { title: "", date: new Date(), location: "" },
    validation: {
      title: (value) => (value?.trim() ? undefined : "Enter a talk title."),
      date: (value) => (value ? undefined : "Choose a date."),
    },
    onSubmit: async (values) => {
      await attempt(() => submit(values));
    },
  });
  const [key] = useState(randomUUID);
  const { pop } = useNavigation();
  async function submit({ title, date, location }: TalkFields) {
    if (!date) return;
    if (
      busy ||
      !(await confirmAlert({
        title: "Create this talk in Inalia?",
        message: `${title} · ${day(date)} · ${location}`,
      }))
    )
      return;
    setBusy(true);
    try {
      const result = await call("manage_talks", {
        action: "create",
        idempotency_key: key,
        data: { title: title.trim(), scheduled_at: day(date), event_location: location || null },
      });
      const created = talk.parse(result.talk);
      await showToast(Toast.Style.Success, "Talk created", created.title);
      pop();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Talk" icon={Icon.Plus} onSubmit={handleSubmit} />
          <Action.Push
            title="Choose Calendar Event"
            icon={Icon.Calendar}
            target={
              <Calendar
                choose={(e) => {
                  reset({ title: e.title, date: new Date(e.date), location: e.location ?? "" });
                }}
              />
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField {...itemProps.title} title="Talk Title" placeholder="Building Accessible Apps" />
      <Form.DatePicker {...itemProps.date} title="Date" type={Form.DatePicker.Type.Date} />
      <Form.TextField {...itemProps.location} title="Location" placeholder="Room 204" />
      <Form.Description text="Use Actions → Choose Calendar Event to prefill from Calendar. Only these fields are shared when you confirm." />
    </Form>
  );
}
