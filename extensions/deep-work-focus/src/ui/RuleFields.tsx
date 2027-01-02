import { type Application, Form } from "@raycast/api";

export type RuleFieldsProps = {
  applications: Application[];
  apps: string[];
  onAppsChange: (apps: string[]) => void;
  sitesText: string;
  onSitesTextChange: (text: string) => void;
  sitesError?: string;
  appsTitle?: string;
  sitesTitle?: string;
};

export function RuleFields({
  applications,
  apps,
  onAppsChange,
  sitesText,
  onSitesTextChange,
  sitesError,
  appsTitle = "Applications",
  sitesTitle = "Websites",
}: RuleFieldsProps) {
  const appByBundle = new Map<string, Application>();
  for (const app of applications) {
    if (app.bundleId && !appByBundle.has(app.bundleId)) {
      appByBundle.set(app.bundleId, app);
    }
  }

  const installedItems = Array.from(appByBundle.values()).sort((a, b) => a.name.localeCompare(b.name));
  // Preserve unavailable bundle IDs already present in the config/category
  const unavailableBundleIds = apps.filter((id) => !appByBundle.has(id));

  return (
    <>
      <Form.TagPicker
        id="apps"
        title={appsTitle}
        placeholder="Search installed applications..."
        value={apps}
        onChange={onAppsChange}
      >
        {unavailableBundleIds.map((bundleId) => (
          <Form.TagPicker.Item key={bundleId} value={bundleId} title={`${bundleId} (Unavailable)`} />
        ))}
        {installedItems.map((app) => (
          <Form.TagPicker.Item
            key={app.bundleId!}
            value={app.bundleId!}
            title={app.name}
            icon={{ fileIcon: app.path }}
          />
        ))}
      </Form.TagPicker>
      <Form.TextArea
        id="sites"
        title={sitesTitle}
        placeholder={"x.com\nyoutube.com/shorts\nmail.google.com"}
        value={sitesText}
        onChange={onSitesTextChange}
        error={sitesError}
        info="One host or URL path per line (e.g. x.com or youtube.com/shorts). Wildcards are not allowed."
      />
    </>
  );
}
