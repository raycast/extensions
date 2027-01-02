import { SchedulesWidget } from "../components/Widget";
import { useSplatoon2Schedules } from "../hooks/use-splatoon-2-schedules";

export default function Widget() {
  const { data, isLoading, revalidate } = useSplatoon2Schedules();

  return (
    <SchedulesWidget command="splatoon-2-schedules" schedules={data} isLoading={isLoading} revalidate={revalidate} />
  );
}
