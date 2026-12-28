import {
  Action,
  ActionPanel,
  Form,
  Icon,
  openExtensionPreferences,
  useNavigation,
  type LaunchProps,
} from "@raycast/api";
import { useState } from "react";
import { AnnualReturnDetailView } from "./components/AnnualReturnDetailView";
import { ANNUAL_RETURN_HUB_URL } from "./lib/constants";

export default function CheckNar1DeadlineCommand(props: LaunchProps<{ arguments: Arguments.CheckNar1Deadline }>) {
  const { push } = useNavigation();
  const initialArg = String(props.arguments?.identifier || "").trim();
  const hasTooShortArg = initialArg.length > 0 && initialArg.length < 2;
  const [identifierError, setIdentifierError] = useState<string | undefined>(
    hasTooShortArg ? "Enter at least 2 characters (name, 8-digit BRN, or CR No.)." : undefined,
  );

  if (initialArg.length >= 2) {
    return <AnnualReturnDetailView identifier={initialArg} isRootView />;
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Check Deadline & Fees"
            icon={Icon.Calendar}
            onSubmit={(values: { identifier: string }) => {
              const cleaned = String(values.identifier || "").trim();
              if (cleaned.length < 2) {
                setIdentifierError("Enter at least 2 characters (name, 8-digit BRN, or CR No.).");
                return;
              }
              setIdentifierError(undefined);
              push(<AnnualReturnDetailView identifier={cleaned} />);
            }}
          />
          <Action.OpenInBrowser title="Open Annual Return Guide" url={ANNUAL_RETURN_HUB_URL} icon={Icon.Globe} />
          <Action title="Open Extension Preferences" onAction={openExtensionPreferences} icon={Icon.Gear} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="identifier"
        title="Company or Identifier"
        defaultValue={initialArg}
        placeholder="e.g. HC BUSINESS LIMITED, 66820292, or 2442486"
        error={identifierError}
        onChange={() => setIdentifierError(undefined)}
      />
      <Form.Description
        title="Free Statutory Check"
        text="Computes the incorporation anniversary, 42-day Form NAR1 deadline, Cap. 622K higher registration fees (HK$ 105–3,480), and IRD BRC renewal fee. Uses 0 detail credits."
      />
    </Form>
  );
}
