import { Form } from "@raycast/api";
import { Site, siteLabel } from "./api";

export function SiteDropdown(props: { sites: Site[]; itemProps: Form.ItemProps<string> }) {
  return (
    <Form.Dropdown title="Site" storeValue {...props.itemProps}>
      {props.sites.map((site) => (
        <Form.Dropdown.Item key={site.id} value={site.id} title={siteLabel(site)} />
      ))}
    </Form.Dropdown>
  );
}
