import { Action, ActionPanel, Form, popToRoot, showToast, Toast } from "@raycast/api";
import { act, call, useOnce } from "./bearing";

type Values = { wins: string; improve: string; one: string; two: string; three: string };
const lines = (s: string) => s.split("\n").filter((x) => x.trim());

export default function WeeklyReview() {
  const once = useOnce();
  const save = async (v: Values) => {
    const args = {
      wins: lines(v.wins),
      improve: lines(v.improve),
      top: [v.one, v.two, v.three].filter((x) => x.trim()),
    };
    if (!Object.values(args).flat().length) {
      await showToast({ style: Toast.Style.Failure, title: "Write at least one line first" });
      return;
    }
    if (await once(() => act("Saving", () => call("save_week_review", args), "Review saved"))) await popToRoot();
  };
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Review" onSubmit={save} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="wins" title="Wins" placeholder="What went well, one per line" />
      <Form.TextArea id="improve" title="To Improve" placeholder="What to do differently, one per line" />
      <Form.Separator />
      <Form.TextField id="one" title="Top Three" placeholder="Most important next week" />
      <Form.TextField id="two" placeholder="Second" />
      <Form.TextField id="three" placeholder="Third" />
      <Form.Description text="Bearing holds time for each, one a day from tomorrow." />
    </Form>
  );
}
