import { ActionPanel, Form } from "@raycast/api";
import type { ReactNode } from "react";
import { siteLabel, useSites } from "./api";
import { LoadErrorActions } from "./load-error-actions";

type SiteFormProps = {
  siteProps: Form.ItemProps<string>;
  submit: ReactNode;
  children: ReactNode;
};

export function SiteForm({ siteProps, submit, children }: SiteFormProps) {
  const { data: sites, isLoading, error, revalidate } = useSites();

  return (
    <Form
      isLoading={isLoading}
      actions={error ? <LoadErrorActions onRetry={revalidate} /> : <ActionPanel>{submit}</ActionPanel>}
    >
      {error ? (
        <Form.Description title="Could not load sites" text={error.message} />
      ) : (
        <Form.Dropdown title="Site" storeValue {...siteProps}>
          {sites.map((site) => (
            <Form.Dropdown.Item key={site.id} value={site.id} title={siteLabel(site)} />
          ))}
        </Form.Dropdown>
      )}
      {children}
    </Form>
  );
}
