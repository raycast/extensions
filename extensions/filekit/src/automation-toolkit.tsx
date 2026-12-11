import { ToolkitHub } from "./components/hub/ToolkitHub";
import { toolkit } from "./components/hub/toolkits";

export default function Command() {
  const t = toolkit("automation-toolkit");
  return <ToolkitHub title={t.title} sections={t.sections} />;
}
