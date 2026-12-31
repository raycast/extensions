import { Form, Icon } from "@raycast/api";
import { BrowserOption } from "../utils/apps";
import { formatDisplayAppName } from "../utils/formHelpers";
import { t } from "../utils/i18n";
import { isLocalAbsolutePath } from "../utils/platform";

interface BrowserDropdownProps {
  dropdownProps: Form.ItemProps<string>;
  browsers: BrowserOption[];
  savedValue?: string;
  matchedBrowser?: BrowserOption;
  description?: string;
}

export function BrowserDropdown({
  dropdownProps,
  browsers,
  savedValue,
  matchedBrowser,
  description,
}: BrowserDropdownProps) {
  return (
    <>
      <Form.Dropdown {...dropdownProps} title={t.openWithBrowserTitle}>
        <Form.Dropdown.Item
          value="default"
          title={t.defaultBrowserOption}
          icon={Icon.Globe}
        />
        {savedValue && !matchedBrowser && (
          <Form.Dropdown.Item
            value={savedValue}
            title={formatDisplayAppName(savedValue)}
            icon={Icon.AppWindow}
          />
        )}
        {browsers.map((browser) => (
          <Form.Dropdown.Item
            key={browser.path}
            value={browser.path}
            title={browser.name}
            icon={
              isLocalAbsolutePath(browser.path)
                ? { fileIcon: browser.path }
                : Icon.Globe
            }
          />
        ))}
      </Form.Dropdown>
      {description && <Form.Description text={description} />}
    </>
  );
}
