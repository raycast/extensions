import { Action, ActionPanel, Form, popToRoot } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { act, call, lifeAreas, read, Rituals, useOnce } from "./bearing";

export default function LifeCheck() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => read<Rituals>("get_rituals"));
  const once = useOnce();
  const ready = !isLoading && !error && data; // saving before the last scores load would overwrite them unseen
  const save = async (v: Record<string, string>) => {
    const scores = Object.fromEntries(Object.entries(v).map(([k, n]) => [k, Number(n)]));
    if (await once(() => act("Saving", () => call("save_life_check", { scores }), "Life check saved")))
      await popToRoot();
  };
  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {ready && <Action.SubmitForm title="Save Life Check" onSubmit={save} />}
          {error && <Action title="Try Again" onAction={revalidate} />}
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          error && !isLoading
            ? "Couldn't load your last life check. Press Enter to try again."
            : "How satisfied are you with each area, from 0 to 10?"
        }
      />
      {ready &&
        lifeAreas.map((a) => (
          <Form.Dropdown key={a} id={a} title={a} defaultValue={String(data.life_check?.scores[a] ?? 5)}>
            {Array.from({ length: 11 }, (_, n) => (
              <Form.Dropdown.Item key={n} value={String(n)} title={String(n)} />
            ))}
          </Form.Dropdown>
        ))}
    </Form>
  );
}
