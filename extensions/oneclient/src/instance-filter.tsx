import { List } from "@raycast/api";
import { Instance } from "./instances";

interface Props {
  instances: Instance[];
  start?: string;
  onChange: (folder: string) => void;
}

export function InstanceFilter({ instances, start, onChange }: Props) {
  return (
    <List.Dropdown id="instance" tooltip="Instance" defaultValue={start} storeValue={!start} onChange={onChange}>
      <List.Dropdown.Item value="all" title="All Instances" />
      {instances.map((i) => (
        <List.Dropdown.Item key={i.id} value={i.folder_name} title={i.name} />
      ))}
    </List.Dropdown>
  );
}
