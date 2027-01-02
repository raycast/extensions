import { RegexTesterView } from "./components/RegexTesterView";
import { regexTesterCommand } from "./lib/registry/extract/regexTester";

export default function Command() {
  return <RegexTesterView command={regexTesterCommand} />;
}
