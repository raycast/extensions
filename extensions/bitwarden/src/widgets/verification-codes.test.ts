import { launchCommand, LaunchType } from "@raycast/api";
import VerificationCodes from "./verification-codes";

jest.unmock("react");
jest.mock("@raycast/api", () => ({
  Widget: { Status: "Status" },
  ActionPanel: "ActionPanel",
  Action: "Action",
  LaunchType: { UserInitiated: "userInitiated" },
  launchCommand: jest.fn(),
}));

it("renders only a static shortcut and opens the authenticator on demand", async () => {
  const { actions, ...card } = VerificationCodes().props;
  expect(card).toEqual({ title: "Verification Codes", subtitle: "Bitwarden", isLoading: false });
  expect(launchCommand).not.toHaveBeenCalled();
  await actions.props.children.props.onAction();
  expect(launchCommand).toHaveBeenCalledWith({ name: "authenticator", type: LaunchType.UserInitiated });
});
