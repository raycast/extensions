import { SelectionForm, useSelection } from "./components/SelectionForm";

export default function Command() {
  return <SelectionForm action="train" selection={useSelection()} />;
}
