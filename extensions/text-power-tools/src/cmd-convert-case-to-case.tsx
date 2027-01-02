import { ConvertCaseView } from "./components/ConvertCaseView";
import { convertCaseToCaseCommand } from "./lib/registry/case/convertCaseToCase";

export default function Command() {
  return <ConvertCaseView command={convertCaseToCaseCommand} />;
}
