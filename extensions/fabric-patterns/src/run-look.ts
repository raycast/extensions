import { Color, Icon } from "@raycast/api";
import type { BgStatus } from "../lib/background";

/**
 * A run's status icon and colour, shared by Fabric History's rows and the Fabric Runs menu so the two
 * look alike (ISC-137.1).
 */
export const STATUS_LOOK: Record<BgStatus, { icon: Icon; color: Color }> = {
  running: { icon: Icon.CircleProgress50, color: Color.Blue },
  done: { icon: Icon.CheckCircle, color: Color.Green },
  failed: { icon: Icon.XMarkCircle, color: Color.Red },
  stopped: { icon: Icon.StopFilled, color: Color.SecondaryText },
};
