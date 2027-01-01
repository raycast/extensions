import TagsList from "./components/manageTagsList";
import StoreGate from "./components/storeGate";

export default function Command() {
  return (
    <StoreGate>
      <TagsList />
    </StoreGate>
  );
}
