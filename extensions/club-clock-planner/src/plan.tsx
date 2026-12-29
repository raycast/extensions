import { useState } from "react";
import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from "@raycast/api";
import { makePlan, at, span, type Inputs } from "./clock";

function Timetable({ plan }: { plan: ReturnType<typeof makePlan> }) {
  const rows = plan.times.map((row, i) =>
    [i + 1, at(row.start), at(row.playEnd), at(row.end)].join(" | "),
  );
  const md = [
    "# " +
      plan.times.length +
      (plan.times.length === 1 ? " round · " : " rounds · ") +
      at(plan.start) +
      " to " +
      at(plan.finish),
    "**" +
      plan.warning +
      "**" +
      (plan.close === null ? "" : " · Room closes at " + at(plan.close)),
    ...(plan.fit ? [plan.fit] : []),
    "Round | Start | Clock budget ends | Buffer ends\n---|---|---|---\n" +
      rows.join("\n"),
    "### " + plan.method + " budget per round",
    "Both clocks together allow " +
      span(plan.base) +
      " of base time plus " +
      span(plan.extra) +
      " for turns. " +
      plan.note,
    "The final buffer is included. Breaks appear between rounds only. Times assume a local day without a clock change.",
  ].join("\n\n");
  return (
    <Detail
      markdown={md}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Schedule" content={plan.text} />
          <Action.CopyToClipboard
            title="Copy Finish Time"
            content={at(plan.finish)}
          />
        </ActionPanel>
      }
    />
  );
}
export default function Command() {
  const { push } = useNavigation();
  // Keep the editable values in the command while the preview is on the stack.
  // Empty fields and the ignored fixed-clock fields should survive Back as typed.
  const [values, setValues] = useState<Inputs>({
    start: "18:30",
    closing: "",
    rounds: "5",
    base: "5",
    mode: "increment",
    bonus: "3",
    moves: "40",
    buffer: "2",
    pause: "5",
  });
  const field = (id: keyof Inputs) => ({
    id,
    value: values[id],
    onChange: (value: string) =>
      setValues((prev) => ({ ...prev, [id]: value })),
  });
  async function submit(data: Inputs) {
    try {
      const plan = makePlan(
        data.mode === "fixed" ? { ...data, bonus: "0", moves: "1" } : data,
      );
      setValues({ ...data });
      push(<Timetable plan={plan} />);
    } catch (e) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Check the clock settings",
        message: e instanceof Error ? e.message : "Invalid value",
      });
    }
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Preview Schedule"
            icon={Icon.Calendar}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Plan one table in local time. Each round can include many simultaneous games." />
      <Form.TextField
        {...field("start")}
        title="Start (24h)"
        placeholder="HH:MM"
      />
      <Form.TextField
        {...field("closing")}
        title="Room Closes (24h)"
        placeholder="Optional, e.g. 20:15"
        info="An earlier or equal time means the following day."
      />
      <Form.TextField {...field("rounds")} title="Rounds" placeholder="1–24" />
      <Form.Separator />
      <Form.TextField
        {...field("base")}
        title="Minutes per Player"
        placeholder="1–240"
      />
      <Form.Dropdown {...field("mode")} title="Clock Mode">
        <Form.Dropdown.Item value="increment" title="Increment" />
        <Form.Dropdown.Item value="delay" title="Simple Delay" />
        <Form.Dropdown.Item value="fixed" title="Fixed (No Turn Allowance)" />
      </Form.Dropdown>
      <Form.TextField
        {...field("bonus")}
        title="Added Seconds per Turn"
        placeholder="0–180"
      />
      <Form.TextField
        {...field("moves")}
        title="Turns per Player"
        placeholder="1–300"
        info="Leave at 40 for zero increment. Fixed mode ignores this field."
      />
      <Form.TextField
        {...field("buffer")}
        title="Buffer Minutes per Round"
        placeholder="0–60"
        info="Include result entry and table reset, even after the last round."
      />
      <Form.TextField
        {...field("pause")}
        title="Break Minutes"
        placeholder="0–120"
        info="Between rounds only."
      />
    </Form>
  );
}
