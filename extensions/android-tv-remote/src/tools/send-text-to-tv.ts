import { Tool } from "@raycast/api";
import { resolveRequestedTv } from "../core/device-registry";
import { deliverSmartTextToTv } from "../core/router";

type Input = {
  /**
   * Text string to type into the currently focused input field on the Android TV.
   */
  text: string;
  /**
   * Whether to press Enter / Search after inserting the text.
   */
  pressEnter?: boolean;
  /**
   * Optional paired TV name. Defaults to the active TV.
   */
  tvName?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const tv = await resolveRequestedTv(input.tvName);
  const preview = input.text.length > 60 ? `${input.text.slice(0, 57)}…` : input.text;
  return {
    message: `Send text to ${tv.name}?`,
    info: [
      { name: "TV", value: tv.name },
      { name: "Text", value: preview },
      { name: "Submit Enter", value: input.pressEnter ? "Yes" : "No" },
    ],
  };
};

export default async function tool(input: Input) {
  const tv = await resolveRequestedTv(input.tvName);

  const res = await deliverSmartTextToTv(input.text, {
    pressEnter: input.pressEnter,
    targetTv: tv,
  });

  return JSON.stringify({
    ok: true,
    tvName: res.tv.name,
    deliveryMethod: res.method,
    submittedEnter: Boolean(input.pressEnter),
  });
}
