import Conversations from "./conversations";
import { approval } from "./client";

export default function NeedsApproval() {
  return <Conversations initial={approval} />;
}
