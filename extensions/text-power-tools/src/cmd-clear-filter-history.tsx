import { DirectCommand } from "./components/DirectCommand";
import { clearFilterHistoryCommand } from "./lib/registry/filter/clearFilterHistory";

export default function Command() {
  return <DirectCommand command={clearFilterHistoryCommand} />;
}
