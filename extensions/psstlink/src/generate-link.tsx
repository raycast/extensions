import { Action, ActionPanel, Form } from "@raycast/api";

import CreateLinkAction from "./components/create-link-action";
import ExpirationDropdown from "./components/expiration-dropdown";

export default function Command() {
  return (
    <Form
      actions={
        <ActionPanel>
          <CreateLinkAction />
          <Action.OpenInBrowser url="https://psstlink.com" title="Open PsstLink in Browser" />
        </ActionPanel>
      }
    >
      <Form.TextArea id="secret" title="Secret" placeholder="Enter sensitive data to securely share..." />
      <ExpirationDropdown />
      <Form.PasswordField
        id="passphrase"
        title="Passphrase"
        placeholder="Optional — recipient must enter this to open the link"
      />
      <Form.Description text="Share the full URL (including #) once. The server copy is destroyed after a single view. Leave Secret empty to generate a random password." />
    </Form>
  );
}
