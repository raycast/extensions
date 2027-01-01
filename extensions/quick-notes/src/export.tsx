import ExportForm from "./components/exportForm";
import StoreGate from "./components/storeGate";

export default function Command() {
  return (
    <StoreGate>
      <ExportForm />
    </StoreGate>
  );
}
