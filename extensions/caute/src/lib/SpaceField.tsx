import { Form } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { spacesToSaveIn } from "./library";
import { sayWhyNot } from "./say";
import { api } from "./session";

/** Where to keep it. Left alone, it goes where Caute puts things for Raycast, which is private unless they chose. */
export function SpaceField({ chosen = "" }: { chosen?: string }) {
  const { data, isLoading } = useCachedPromise(() => spacesToSaveIn(api), [], {
    onError: (error) => void sayWhyNot("Couldn't get your spaces", error),
  });
  // A draft's space is offered before the list arrives, or the form would quietly go back to the usual place.
  const waiting = chosen && !data?.some((s) => s.id === chosen);
  return (
    <Form.Dropdown id="space" title="Space" isLoading={isLoading} defaultValue={chosen}>
      <Form.Dropdown.Item value="" title="The usual place" />
      {waiting && <Form.Dropdown.Item key={chosen} value={chosen} title="The space you chose" />}
      {(data ?? []).map((s) => (
        <Form.Dropdown.Item key={s.id} value={s.id} title={s.team ? `${s.team} · ${s.name}` : s.name} />
      ))}
    </Form.Dropdown>
  );
}
