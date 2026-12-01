import { listPairedTvs, resolveActiveTv } from "../core/device-registry";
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

export default async function tool(input: Input) {
  const [allTvs, activeTv] = await Promise.all([listPairedTvs(), resolveActiveTv()]);
  const tv =
    (input.tvName ? allTvs.find((t) => t.name.toLowerCase().includes(input.tvName!.toLowerCase())) : undefined) ??
    activeTv;

  if (!tv) {
    throw new Error("No Android TV is paired yet.");
  }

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
