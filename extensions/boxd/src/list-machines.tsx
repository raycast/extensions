import { AuthGate } from "@/modules/boxd";
import { ListMachinesCommand } from "@/modules/machine/components/list";

export default function Command() {
  return (
    <AuthGate view="list">
      <ListMachinesCommand />
    </AuthGate>
  );
}
