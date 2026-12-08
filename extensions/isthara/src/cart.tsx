import { Authenticated } from "./components/Authenticated";
import { CartView } from "./components/CartView";

export default function Command() {
  return (
    <Authenticated>
      <CartView />
    </Authenticated>
  );
}
