import { withAccessToken } from "@raycast/utils";
import { AskList } from "./AskList";
import { oversia } from "./oversia";

function Waiting() {
  return <AskList status="waiting" empty="Nothing is waiting for you" />;
}

export default withAccessToken(oversia)(Waiting);
