import ImportForm from "./components/importForm";
import StoreGate from "./components/storeGate";

export default function ImportNotes() {
  return (
    <StoreGate>
      <ImportForm />
    </StoreGate>
  );
}
