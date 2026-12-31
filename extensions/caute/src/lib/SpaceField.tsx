import { Form } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { spacesToSaveIn } from "./library";
import { api } from "./session";

/** Where to keep it. Left alone, it goes where Caute puts things for Raycast, which is private unless they chose. */
export function SpaceField() {
  const { data, isLoading } = useCachedPromise(() => spacesToSaveIn(api), [], { onError: () => {} });
  return (
    <Form.Dropdown id="space" title="Space" isLoading={isLoading} defaultValue="">
      <Form.Dropdown.Item value="" title="The usual place" />
      {(data ?? []).map((s) => (
        <Form.Dropdown.Item key={s.id} value={s.id} title={s.team ? `${s.team} · ${s.name}` : s.name} />
      ))}
    </Form.Dropdown>
  );
}
