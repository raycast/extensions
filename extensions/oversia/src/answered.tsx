import { withAccessToken } from "@raycast/utils";
import { AskList } from "./AskList";
import { oversia } from "./oversia";

function Answered() {
  return <AskList status="answered" empty="No answers yet" />;
}

export default withAccessToken(oversia)(Answered);
