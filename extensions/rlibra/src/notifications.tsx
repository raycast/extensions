import { NotificationsView } from "./components/notifications";
import { useAuth } from "./lib/use-auth";

export default function NotificationsCommand() {
  const auth = useAuth();

  return <NotificationsView auth={auth} updateCommandSubtitle />;
}
