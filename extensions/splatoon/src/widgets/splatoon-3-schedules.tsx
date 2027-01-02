import { SchedulesWidget } from "../components/Widget";
import { useSplatoon3Schedules } from "../hooks/use-splatoon-3-schedules";

export default function Widget() {
  const { data, isLoading, revalidate } = useSplatoon3Schedules();

  return (
    <SchedulesWidget command="splatoon-3-schedules" schedules={data} isLoading={isLoading} revalidate={revalidate} />
  );
}
