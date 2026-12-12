import { activeTabUrl } from "./source";
import { shortenAndCopy } from "./quick";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "./auth";

async function Command() {
  await shortenAndCopy(
    await activeTabUrl(),
    "Open a web page in a browser with the Raycast browser extension installed.",
  );
}

export default withAccessToken(fupiAuth)(Command);
