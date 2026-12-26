import { Color } from "@raycast/api";
import { Stage } from "../api/parcels";

export const STAGES: { stage: Stage; title: string; color: Color }[] = [
  { stage: "waiting", title: "Ready for Pickup", color: Color.Green },
  { stage: "transit", title: "In Transit", color: Color.Blue },
  { stage: "created", title: "Awaiting Shipment", color: Color.Orange },
  { stage: "other", title: "Other", color: Color.Red },
  { stage: "received", title: "Received", color: Color.SecondaryText },
];
