import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { getAllRoutines } from "./lib/api";
import RoutineListItem from "./components/RoutineListItem";

export default function Command() {
  const { data, isLoading } = usePromise(getAllRoutines);

  return (
    <List isLoading={isLoading}>
      {data?.map((routine) => (
        <RoutineListItem key={routine.id} routine={routine} />
      ))}
    </List>
  );
}
