import { Form } from "@raycast/api";

export default function ExpirationDropdown() {
  return (
    <Form.Dropdown id="expiration" title="Expire After" storeValue defaultValue="1h">
      <Form.Dropdown.Item value="30m" title="30 Minutes" />
      <Form.Dropdown.Item value="1h" title="1 Hour" />
      <Form.Dropdown.Item value="4h" title="4 Hours" />
      <Form.Dropdown.Item value="1d" title="1 Day" />
      <Form.Dropdown.Item value="3d" title="3 Days" />
      <Form.Dropdown.Item value="7d" title="7 Days" />
    </Form.Dropdown>
  );
}
