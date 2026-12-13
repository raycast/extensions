import { LaunchProps, showHUD, showToast, Toast } from "@raycast/api";
import { withAccessToken, getAccessToken } from "@raycast/utils";
import { google } from "./oauth";
import { createContact, searchContacts } from "./api";

async function quickAddContact(props: LaunchProps<{ arguments: Arguments.QuickAddContact }>) {
  const firstName = props.arguments.firstName.trim();
  const lastName = props.arguments.lastName?.trim() ?? "";
  const email = props.arguments.email?.trim();
  const fullName = [firstName, lastName].filter(Boolean).join(" ");
  const { token } = getAccessToken();

  try {
    const existing = await searchContacts(token, fullName);
    const isDuplicate = existing.some(
      (p) =>
        (p.names?.[0]?.givenName ?? "").toLowerCase() === firstName.toLowerCase() &&
        (p.names?.[0]?.familyName ?? "").toLowerCase() === lastName.toLowerCase(),
    );

    const person = {
      names: [{ givenName: firstName, ...(lastName ? { familyName: lastName } : {}) }],
      ...(email ? { emailAddresses: [{ value: email }] } : {}),
    };

    await createContact(token, person);

    if (isDuplicate) {
      await showToast({
        style: Toast.Style.Success,
        title: `Added ${fullName}`,
        message: "A contact with this name already exists",
      });
    } else {
      await showHUD(`Added ${fullName}`);
    }
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Failed to add contact",
      message: String(error),
    });
  }
}

export default withAccessToken(google())(quickAddContact);
