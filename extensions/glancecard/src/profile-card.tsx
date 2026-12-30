import { type LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { LoginLookGrid } from "./components/card-views";
import { github } from "./lib/github";

function ProfileCard({ arguments: args }: LaunchProps<{ arguments: Arguments.ProfileCard }>) {
  return <LoginLookGrid kind="profile" typed={args.login} />;
}

export default withAccessToken(github)(ProfileCard);
