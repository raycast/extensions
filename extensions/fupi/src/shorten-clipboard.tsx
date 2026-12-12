import { Clipboard } from "@raycast/api";
import { findUrl } from "./api";
import { shortenAndCopy } from "./quick";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth } from "./auth";

async function Command() {
  await shortenAndCopy(
    findUrl(await Clipboard.readText()),
    "Copy an http or https address first.",
  );
}

export default withAccessToken(fupiAuth)(Command);
