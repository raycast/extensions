import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { ReactElement } from "react";

import type { CommandName } from "../lib/config";
import { showFailure } from "../lib/errors";
import { listOrganizations, type Organization, selectOrganization } from "../lib/session";

export function OrganizationForm(props: {
  readonly command: CommandName;
  readonly onSelected: () => void;
  readonly organizations?: readonly Organization[];
  readonly pushed?: boolean;
}): ReactElement {
  const { pop } = useNavigation();
  const listed = usePromise(listOrganizations, [props.command], { execute: !props.organizations });
  const organizations = props.organizations ?? listed.data ?? [];

  async function submit(values: { readonly organization: string }): Promise<void> {
    const organization = organizations.find((entry) => entry.id === values.organization);
    if (!organization) return;
    try {
      await selectOrganization(organization);
      await showToast({ style: Toast.Style.Success, title: `Using ${organization.name}` });
      if (props.pushed) pop();
      props.onSelected();
    } catch (error) {
      await showFailure("Could not use that organization", error);
    }
  }

  return (
    <Form
      isLoading={listed.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Use Organization" icon={Icon.Building} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text="Your Shipmail connection covers several organizations. Choose the one Raycast should use." />
      <Form.Dropdown id="organization" title="Organization">
        {organizations.map((organization) => (
          <Form.Dropdown.Item key={organization.id} value={organization.id} title={organization.name} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
