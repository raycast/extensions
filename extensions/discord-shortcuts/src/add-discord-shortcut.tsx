import { popToRoot } from "@raycast/api";
import { BindingForm } from "./components/binding-form";

export default function Command() {
  return <BindingForm mode="add" isRoot onSave={async () => {}} onComplete={() => popToRoot()} />;
}
