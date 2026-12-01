import { AuthGate } from "@/modules/boxd";
import { CreateMachineCommand } from "@/modules/machine/components/create";
import type { CreateMachineCommandProps } from "@/modules/machine/types";

export default function Command(props: CreateMachineCommandProps) {
  return (
    <AuthGate view="form">
      <CreateMachineCommand {...props} />
    </AuthGate>
  );
}
