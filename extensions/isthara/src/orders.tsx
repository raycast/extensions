import { Authenticated } from "./components/Authenticated";
import { OrdersView } from "./components/OrdersView";

export default function Command() {
  return (
    <Authenticated>
      <OrdersView />
    </Authenticated>
  );
}
