import { TemperatureForm } from "./components/forms";

interface TemperatureProps {
  launchContext?: { acId?: number };
}

export default function Command(props: TemperatureProps) {
  return <TemperatureForm acId={props.launchContext?.acId} standalone={true} />;
}
