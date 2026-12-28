import { Browser } from "./components/browser";

const EMPTY = { title: "No Stations", description: "Add stations to My Live Radio in Roon" };

export default function LiveRadio() {
  return <Browser hierarchy="internet_radio" placeholder="Filter stations" empty={EMPTY} />;
}
