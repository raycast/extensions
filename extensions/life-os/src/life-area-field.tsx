import { Form } from "@raycast/api";
import { LIFE_AREAS } from "./places";

/** Which life area this belongs to. "No life area" leaves it untagged. */
export function LifeAreaField(props: { value: string; onChange: (value: string) => void }) {
  return (
    <Form.Dropdown id="lifeArea" title="Life area" value={props.value} onChange={props.onChange}>
      <Form.Dropdown.Item value="" title="No life area" />
      {LIFE_AREAS.map((area) => (
        <Form.Dropdown.Item key={area.id} value={area.id} icon={area.icon} title={area.title} />
      ))}
    </Form.Dropdown>
  );
}
