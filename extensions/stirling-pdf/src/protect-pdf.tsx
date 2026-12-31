import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { addPassword, removePassword } from "./lib/tools";
import { protectionProblems } from "./lib/validation";

interface Values extends ToolValues {
  operation: string;
  password: string;
  confirmation: string;
  ownerPassword: string;
  preventPrinting: boolean;
  preventModify: boolean;
  preventExtractContent: boolean;
  removeAll: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Protect or Unlock PDF"
      progressTitle="Processing PDF"
      initialValues={{
        operation: "add",
        password: "",
        confirmation: "",
        ownerPassword: "",
        preventPrinting: false,
        preventModify: false,
        preventExtractContent: false,
        removeAll: false,
      }}
      validate={(values) => (values.operation === "add" ? protectionProblems(values) : {})}
      buildRequests={({ files, operation, password, ownerPassword, removeAll, ...options }) =>
        files.map((file) =>
          operation === "add"
            ? addPassword(file, {
                password,
                ownerPassword,
                preventPrinting: options.preventPrinting,
                preventModify: options.preventModify,
                preventExtractContent: options.preventExtractContent,
              })
            : removePassword(file, password, removeAll),
        )
      }
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Operation" {...item("operation")}>
            <Form.Dropdown.Item value="add" title="Add a Password" />
            <Form.Dropdown.Item value="remove" title="Remove the Password" />
          </Form.Dropdown>
          {values.operation === "remove" ? (
            <>
              <Form.PasswordField title="Current Password" placeholder="Enter current password" {...item("password")} />
              <Form.Checkbox
                label="Also remove restrictions"
                info="Enter the permissions password above. Otherwise restrictions such as no printing are kept."
                {...item("removeAll")}
              />
            </>
          ) : (
            <>
              <Form.PasswordField
                title="Password to Open"
                placeholder="Enter password"
                info="Leave empty to only add restrictions."
                {...item("password")}
              />
              <Form.PasswordField title="Confirm Password" placeholder="Repeat password" {...item("confirmation")} />
              <Form.PasswordField
                title="Permissions Password"
                placeholder="Optional"
                info="Needed to change the restrictions below. Must differ from the password to open."
                {...item("ownerPassword")}
              />
              <Form.Checkbox title="Restrictions" label="Prevent printing" {...item("preventPrinting")} />
              <Form.Checkbox label="Prevent modification" {...item("preventModify")} />
              <Form.Checkbox label="Prevent copying content" {...item("preventExtractContent")} />
            </>
          )}
        </>
      )}
    </ToolForm>
  );
}
