import {
  Action,
  ActionPanel,
  Form,
  getPreferenceValues,
  Icon,
  PopToRootType,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { withAccountCheck } from "./components/with-account-check";
import { useEffect, useRef, useState } from "react";
import {
  createTask,
  getDefaultChannel,
  getRecentChannel,
  rememberLastChannel,
  setChannel,
} from "./lib/sunsama-client";
import { requireSession } from "./lib/mcp";
import { ChannelPickState, nextChannelPickState } from "./lib/channels";
import { toDayString } from "./lib/date";
import { reportError } from "./lib/errors";
import { isPriority } from "./lib/priority";
import { parseDuration, parseSubtasks } from "./lib/time";
import {
  ChannelDropdown,
  RefreshChannelsAction,
  useChannels,
} from "./components/channel-dropdown";
import { PlanningFields } from "./components/planning-fields";
import { useAccountPromise } from "./lib/use-account-promise";
import { useFormSession } from "./lib/use-form-session";

interface FormValues {
  task: string;
  notes: string;
  day: Date | null;
  channel: string;
  position: string;
  timeEstimate: string;
  mode: string;
  priority: string;
  dueDate: Date | null;
  objective: string;
  subtasks: string;
}

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s);

const TIME_HINT = "1h 30m · 90 · 1:15 · 45m";

function AddTask() {
  const [submitting, setSubmitting] = useState(false);
  // A second submit would create the task twice.
  const inFlight = useRef(false);
  const { defaultPosition, rememberChannelMinutes } =
    getPreferenceValues<Preferences.AddTask>();
  const rememberFor = Number(rememberChannelMinutes) || 0;
  const channels = useChannels();

  // The channel to start on: the one just used, while it's still recent, and
  // otherwise the saved default. Resolved together so the field is only set
  // once and doesn't visibly change under the cursor.
  const { data: startingChannel } = useAccountPromise(
    async (minutes: number) => {
      const recent = await getRecentChannel(minutes);
      if (recent) return recent;
      return (await getDefaultChannel())?.name ?? "";
    },
    [rememberFor],
  );

  // useForm keeps the fields controlled, which is what lets the saved default
  // channel be applied below once it resolves — `defaultValue` is only read
  // once per component lifecycle and would ignore it.
  const { handleSubmit, itemProps, setValue } = useForm<FormValues>({
    onSubmit: submit,
    initialValues: {
      task: "",
      notes: "",
      day: new Date(),
      channel: startingChannel ?? "",
      position: defaultPosition,
      timeEstimate: "",
      mode: "focused",
      priority: "",
      dueDate: null,
      objective: "",
      subtasks: "",
    },
    validation: {
      task: FormValidation.Required,
      // Optional, but must parse when filled in.
      timeEstimate: (value) =>
        value?.trim() && parseDuration(value) === null
          ? `Enter a time like ${TIME_HINT}`
          : undefined,
    },
  });

  // Whether the channel was picked by the user or filled in for them. Recorded
  // as it happens rather than compared at submit, so switching away and back
  // still counts as a deliberate choice.
  const [channelPick, setChannelPick] = useState<ChannelPickState>({
    autoFilled: null,
    touched: false,
  });

  const submitSession = useFormSession(() => {
    setValue("channel", "");
    setValue("objective", "");
    setChannelPick({ autoFilled: "", touched: false });
  });

  // On the very first run (no cache yet), apply it once it resolves — but never
  // over a channel the user picked while it was still resolving.
  useEffect(() => {
    if (!startingChannel || channelPick.touched) return;
    setChannelPick((pick) => ({ ...pick, autoFilled: startingChannel }));
    setValue("channel", startingChannel);
  }, [startingChannel, channelPick.touched, setValue]);

  async function submit(values: FormValues) {
    if (inFlight.current) return;
    inFlight.current = true;

    const entry = values.task.trim();

    // The single field supports three shapes; the server handles the link
    // natively (Trello/GitHub/Todoist/ClickUp/… or a plain web page):
    //   "<link> <title>" → link it, and use the text after the space as the title
    //   "<link>"         → link it, title comes from the linked item
    //   "<text>"         → a plain task title
    let url: string | undefined;
    let title = entry;
    const leading = entry.match(/^(\S+)\s+(.+)$/);
    if (leading && isUrl(leading[1])) {
      url = leading[1];
      title = leading[2].trim();
    } else if (isUrl(entry)) {
      url = entry;
      title = "";
    }

    // Validation already rejected anything unparseable.
    const timeEstimate = values.timeEstimate.trim()
      ? (parseDuration(values.timeEstimate) as number)
      : undefined;

    setSubmitting(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Creating task…",
    });
    // A link may carry its own channel automation server-side (e.g. a Trello
    // board mapped to a channel). Only worth deferring to it when the channel
    // field is still whatever it auto-filled to — an explicit pick always wins.
    const deferToAutomation = !!url && !channelPick.touched;

    try {
      const session = await submitSession(
        Boolean(values.channel || values.objective),
      );
      const created = await createTask({
        title,
        day: toDayString(values.day ?? new Date()),
        url,
        notes: values.notes.trim() || undefined,
        channel: deferToAutomation ? undefined : values.channel || undefined,
        position: values.position === "bottom" ? "bottom" : "top",
        timeEstimate,
        subtasks: parseSubtasks(values.subtasks),
        parallel: values.mode === "parallel",
        priority: isPriority(values.priority) ? values.priority : undefined,
        dueDate: values.dueDate ? toDayString(values.dueDate) : undefined,
        objectiveId: values.objective || undefined,
      });

      // No automation fired — fall back to the default/recent channel so a
      // link without one still lands where every other task would.
      let channelFailed = false;
      if (
        deferToAutomation &&
        !created.channel &&
        created.id &&
        values.channel
      ) {
        // The task exists by now, so a failure here is not a failed creation.
        // Reporting it as one would send the user back to a filled-in form and
        // invite a retry that creates a duplicate — say what actually went
        // wrong instead and leave the task standing without a channel.
        try {
          await requireSession(session);
          await setChannel(created.id, values.channel);
        } catch {
          channelFailed = true;
        }
      }

      // Recorded after the task lands, so the next one can start here while
      // it's still recent — the picked channel, whichever channel automation
      // assigned, or the default just applied as a fallback. Nothing to record
      // when the fallback didn't take.
      await rememberLastChannel(
        channelFailed ? "" : created.channel || values.channel || "",
        session,
      );
      await toast.hide();
      // Close and go back to root. Without an explicit type this follows the
      // user's "Pop to Root Search" preference, which can leave the filled-in
      // form on the stack for the next launch.
      await showHUD(
        channelFailed
          ? `Added task: ${created.title} — couldn't set the channel`
          : created.channel
            ? `Added task: ${created.title} → ${created.channel}`
            : `Added task: ${created.title}`,
        {
          popToRootType: PopToRootType.Immediate,
          clearRootSearch: true,
        },
      );
    } catch (error) {
      toast.hide();
      await reportError(error, "Failed to create task");
    } finally {
      setSubmitting(false);
      inFlight.current = false;
    }
  }

  return (
    <Form
      isLoading={submitting}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Task"
            icon={Icon.Plus}
            onSubmit={handleSubmit}
          />
          <RefreshChannelsAction channels={channels} />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.task}
        title="Task"
        placeholder="What needs doing — or paste a link"
        autoFocus
      />
      <Form.TextArea
        {...itemProps.notes}
        title="Notes"
        placeholder="Optional details (Markdown supported)"
        enableMarkdown
      />
      <Form.DatePicker
        {...itemProps.day}
        title="Day"
        type={Form.DatePicker.Type.Date}
      />
      <Form.Separator />
      <ChannelDropdown
        {...itemProps.channel}
        channels={channels}
        onChange={(value) => {
          setChannelPick((pick) => nextChannelPickState(pick, value));
          itemProps.channel.onChange?.(value);
        }}
      />
      <Form.Dropdown {...itemProps.position} title="Position">
        <Form.Dropdown.Item
          value="top"
          title="Top of day"
          icon={Icon.ArrowUp}
        />
        <Form.Dropdown.Item
          value="bottom"
          title="Bottom of day"
          icon={Icon.ArrowDown}
        />
      </Form.Dropdown>
      <Form.TextField
        {...itemProps.timeEstimate}
        title="Time Estimate"
        placeholder={TIME_HINT}
      />
      <PlanningFields
        mode={itemProps.mode}
        priority={itemProps.priority}
        dueDate={itemProps.dueDate}
        objective={itemProps.objective}
        day={toDayString(itemProps.day.value ?? new Date())}
      />
      <Form.TextArea
        {...itemProps.subtasks}
        title="Subtasks"
        placeholder="One subtask per line"
      />
    </Form>
  );
}

export default withAccountCheck(AddTask, <Form isLoading />);
