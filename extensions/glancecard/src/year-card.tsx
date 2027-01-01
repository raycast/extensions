import { type LaunchProps } from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { LoginLookGrid } from "./components/card-views";
import { github } from "./lib/github";

/** A login's year on GitHub, in every look: the running year from 1 December, the year just ended before. */
function YearCard({ arguments: args }: LaunchProps<{ arguments: Arguments.YearCard }>) {
  return <LoginLookGrid kind="year" typed={args.login} />;
}

export default withAccessToken(github)(YearCard);
