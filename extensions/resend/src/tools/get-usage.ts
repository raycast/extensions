import { getResend, withResend } from "../lib/oauth";
import { unwrapResponse } from "./utils";

const tool = async () => {
  const response = await getResend().usage.get();
  return unwrapResponse(response, "get usage");
};

export default withResend(tool);
