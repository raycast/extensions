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
import { runAppleScript, usePromise } from "@raycast/utils";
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
    <List navigationTitle="Next 30 Days" isLoading={isLoading}>
      {data?.map((e, i) => (
        <List.Item
          key={i}
          title={e.title}
          subtitle={new Date(e.date).toLocaleString()}
          actions={
            <ActionPanel>
              <Action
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
export default function CreateTalk() {
  const [title, setTitle] = useState(""),
    [date, setDate] = useState<Date | null>(new Date()),
    [location, setLocation] = useState(""),
    [busy, setBusy] = useState(false);
  const [key] = useState(randomUUID);
  const { pop } = useNavigation();
  async function submit() {
    if (!date || !title.trim()) throw new Error("Provide a title and date.");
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
          <Action.SubmitForm
            title="Create Talk"
            onSubmit={async () => {
              await attempt(submit);
            }}
          />
          <Action.Push
            title="Choose Calendar Event"
            icon={Icon.Calendar}
            target={
              <Calendar
                choose={(e) => {
                  setTitle(e.title);
                  setDate(new Date(e.date));
                  setLocation(e.location ?? "");
                }}
              />
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="title" title="Talk Title" value={title} onChange={setTitle} />
      <Form.DatePicker
        id="date"
        title="Date"
        type={Form.DatePicker.Type.Date}
        value={date}
        onChange={setDate}
      />
      <Form.TextField id="location" title="Location" value={location} onChange={setLocation} />
      <Form.Description text="Use Actions → Choose Calendar Event to prefill from Calendar. Only these fields are shared when you confirm." />
    </Form>
  );
}
