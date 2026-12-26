import { ToolkitHub } from "./components/hub/ToolkitHub";
import { toolkit } from "./components/hub/toolkits";

export default function Command() {
  const t = toolkit("developer-toolkit");
  return <ToolkitHub title={t.title} sections={t.sections} />;
}
